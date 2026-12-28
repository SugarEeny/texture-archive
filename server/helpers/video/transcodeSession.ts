import { spawn, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { resolvedFfmpegPath } from './ffmpegConfig';
import { buildHlsArgs, SEGMENT_SECONDS } from './transcodeArgs';
import { InitCache, produceInitAside, READY_TIMEOUT_MS, sleep, waitForFile } from './transcodeInit';
import { HttpError } from '../HttpError';
import { logger } from '../logger';

export interface TranscodePlan {
  inputPath: string;
  /** `-i` の前に置く引数（GPU での読み解き。encoderStrategy.videoInputArgs） */
  videoInputArgs: string[];
  videoEncodeArgs: string[];
  /** 音声ストリーム内の 0 始まり相対 index（-map 0:a:N の N） */
  audioTrackIndex: number;
  /** GPU の変換が異常終了したときに使う CPU の引数。CPU で変換する計画では無し */
  fallback?: { videoInputArgs: string[]; videoEncodeArgs: string[] };
}

/** ffmpeg の起動（テストで差し替える） */
export type SpawnFn = (command: string, args: string[]) => ChildProcess;
const defaultSpawn: SpawnFn = (command, args) => spawn(command, args, { stdio: 'ignore' });

interface Session {
  startIndex: number;
  dir: string;
  proc: ChildProcess;
  lastAccess: number;
  lastRequested: number;
  paused: boolean;
  /** CPU の引数（plan.fallback）で変換している */
  usingFallback: boolean;
}

const IDLE_MS = 20_000;
const MAX_SESSIONS = 2;
/** これ以上先のセグメントまで作ったら ffmpeg を一時停止（≒40秒分の先読み） */
const BUFFER_AHEAD = 10;
const FFMPEG = resolvedFfmpegPath ?? 'ffmpeg';

/**
 * オンデマンド HLS（fMP4）トランスコードのセッション管理。
 * ffmpeg は全速で生成し（先頭/シークが速い）、先読みが BUFFER_AHEAD を超えたら
 * SIGSTOP で一時停止、必要になったら SIGCONT で再開する（CPU 張り付き防止）。
 * 大きな前方シークは新セッション（-ss 再開）、idle/上限で停止・掃除する。
 * 注意: SIGSTOP/SIGCONT は POSIX 前提（dev macOS / Docker Linux）。
 * GPU の変換が異常終了したら、同じ dir を空にして CPU の引数（plan.fallback）で作り直し、
 * その key は以後最初から CPU で変換する（同じ動画は同じ理由で落ち続けるため）。
 * 注意: ensure()/tick() は「await を挟まない同期実行」で sessions Map の
 * check-then-act アトミック性を得ている。この経路上の fs（mkdirSync/readdirSync）は
 * 意図的に同期のまま。
 */
export class TranscodeSessionManager {
  private sessions = new Map<string, Session>();
  /** GPU の変換が落ちた key。次のセッションから CPU で変換する */
  private fellBack = new Set<string>();
  /** 0 から作った init.mp4 の控え（key ごと・古い順に捨てる） */
  private inits = new InitCache();
  /** 作っている最中の init（同時に頼まれても変換は 1 本） */
  private initJobs = new Map<string, Promise<Buffer>>();
  /** init のためだけに変換している作業フォルダ → その ffmpeg */
  private initProcs = new Map<string, ChildProcess>();
  private timer: ReturnType<typeof setInterval>;
  /** shutdown 済み。待ちを打ち切り、作り直しもしない */
  private closed = false;

  constructor(
    private rootDir: string,
    private spawnFn: SpawnFn = defaultSpawn
  ) {
    this.timer = setInterval(() => this.tick(), 1000);
    this.timer.unref?.();
  }

  /**
   * init.mp4 は 0 から作ったものを返す（途中から作ると冒頭の空白 = edit list が開始位置ぶん
   * 入り、0 から作ったセグメントと組むと映像がずれうる）。途中から作っているセッションは
   * 止めない: 画質の切り替え後はセグメントと init がほぼ同時に頼まれ、作り直すと先に頼まれた
   * セグメントの作業場所が消えて返らなくなる。作った init は key ごとに控えて使い回す。
   */
  async getInit(key: string, plan: TranscodePlan): Promise<Buffer> {
    const cached = this.inits.get(key);
    if (cached) return cached;
    const pending = this.initJobs.get(key);
    if (pending) return pending;
    const job = this.produceInit(key, plan).finally(() => this.initJobs.delete(key));
    this.initJobs.set(key, job);
    return job;
  }

  private async produceInit(key: string, plan: TranscodePlan): Promise<Buffer> {
    const buf = await this.readInitFromSession(key, plan);
    this.inits.set(key, buf);
    return buf;
  }

  /** 0 から作っているセッションの init を読む。待っている間に入れ替わったら選び直す */
  private async readInitFromSession(key: string, plan: TranscodePlan): Promise<Buffer> {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const cur = this.sessions.get(key);
      if (cur && cur.startIndex > 0) {
        return produceInitAside({
          rootDir: this.rootDir,
          key,
          plan,
          useFallback: this.fellBack.has(key),
          ffmpeg: FFMPEG,
          spawnFn: this.spawnFn,
          running: this.initProcs,
          stopped: () => this.closed
        });
      }
      const s = cur ?? this.ensure(key, 0, plan);
      this.resume(s);
      const alive = () => {
        s.lastAccess = Date.now();
        return this.sessions.get(key) === s;
      };
      // seg_0 が作られた時点で init.mp4 は完全に書き終わっている（init はセグメントより先に出力）
      const ok = await waitForFile(path.join(s.dir, 'seg_0.m4s'), {
        alive,
        stopped: () => this.closed
      }).then(
        () => true,
        (e: unknown) => (e instanceof HttpError && e.status === 502 ? false : Promise.reject(e))
      );
      const buf = ok
        ? await fs.promises.readFile(path.join(s.dir, 'init.mp4')).catch(() => null)
        : null;
      if (buf) return buf;
    }
    throw new HttpError(504, 'Transcode timeout');
  }

  /**
   * 待っている間にセッションが止められたら（上限での入れ替え・後ろ向きのシーク）作り直して
   * 待ち直す。消えた作業場所を待ち続けると、やり直さないネイティブ HLS が止まったままになる。
   * signal で要求の取り消しを受けたら待つのをやめる（捨てられた要求に作り直しをさせない）
   */
  async getSegment(
    key: string,
    index: number,
    plan: TranscodePlan,
    signal?: AbortSignal
  ): Promise<Buffer> {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    for (;;) {
      const s = this.ensure(key, index, plan);
      s.lastRequested = Math.max(s.lastRequested, index);
      if (this.maxProduced(s.dir) < index + BUFFER_AHEAD) this.resume(s);
      if (await this.waitForSegment(key, s, index, deadline, signal)) {
        // 読む直前に止められて消えることもあるので、その時も待ち直す
        const buf = await fs.promises
          .readFile(path.join(s.dir, `seg_${index}.m4s`))
          .catch(() => null);
        if (buf) return buf;
      }
    }
  }

  /**
   * 現在アクティブなセッションのディレクトリ名（basename）。
   * ストレージ管理の孤立判定で「manager が今使っている dir」を除外するために使う。
   * サーバー再起動後はこの Map も ffmpeg も失われるため、残った dir は定義上すべて孤立。
   */
  listActiveDirs(): Set<string> {
    const names = new Set<string>();
    for (const session of this.sessions.values()) names.add(path.basename(session.dir));
    for (const dir of this.initProcs.keys()) names.add(path.basename(dir));
    return names;
  }

  /** 全セッション停止・ディレクトリ削除・タイマ解除（テスト/シャットダウン用） */
  shutdown(): void {
    clearInterval(this.timer);
    this.closed = true;
    for (const key of [...this.sessions.keys()]) this.kill(key);
    for (const proc of this.initProcs.values()) proc.kill('SIGKILL');
  }

  /** 1 秒毎: idle 停止と先読み超過時の一時停止 */
  private tick(): void {
    const now = Date.now();
    for (const [key, s] of this.sessions) {
      if (now - s.lastAccess > IDLE_MS) {
        this.kill(key);
      } else if (!s.paused && this.maxProduced(s.dir) >= s.lastRequested + BUFFER_AHEAD) {
        this.pause(s);
      }
    }
  }

  private ensure(key: string, index: number, plan: TranscodePlan): Session {
    const cur = this.sessions.get(key);
    if (cur && cur.startIndex <= index && index <= this.maxProduced(cur.dir) + BUFFER_AHEAD) {
      cur.lastAccess = Date.now();
      return cur;
    }
    if (cur) this.kill(key);
    return this.start(key, index, plan);
  }

  private start(key: string, startIndex: number, plan: TranscodePlan): Session {
    if (this.sessions.size >= MAX_SESSIONS) this.reapLru();
    const safe = key.replace(/[^\w-]/g, '_');
    const dir = path.join(this.rootDir, `${safe}_${startIndex}_${Date.now()}`);
    // 意図的に同期: ensure()→start() は await を挟まず Map 更新まで到達する必要がある（async 化は同一 key の ffmpeg 二重起動リスク）
    fs.mkdirSync(dir, { recursive: true });
    const session: Session = {
      startIndex,
      dir,
      proc: null as unknown as ChildProcess, // 直後の launch で入る
      lastAccess: Date.now(),
      lastRequested: startIndex,
      paused: false,
      usingFallback: this.fellBack.has(key) && plan.fallback !== undefined
    };
    this.launch(key, session, plan);
    this.sessions.set(key, session);
    return session;
  }

  private launch(key: string, s: Session, plan: TranscodePlan): void {
    const video = s.usingFallback && plan.fallback ? plan.fallback : plan;
    const args = buildHlsArgs({
      inputPath: plan.inputPath,
      startIndex: s.startIndex,
      segmentSeconds: SEGMENT_SECONDS,
      videoInputArgs: video.videoInputArgs,
      videoEncodeArgs: video.videoEncodeArgs,
      outDir: s.dir,
      audioTrackIndex: plan.audioTrackIndex
    });
    const proc = this.spawnFn(FFMPEG, args);
    proc.on('error', (e) => logger.error('video', 'Failed to spawn ffmpeg', e));
    proc.on('exit', (code, signal) => this.onExit(key, s, proc, plan, code, signal));
    s.proc = proc;
    s.paused = false;
  }

  /** 異常終了した GPU の変換を CPU でやり直す。こちらが止めた（signal）・正常終了・入れ替え済みは何もしない */
  private onExit(
    key: string,
    s: Session,
    proc: ChildProcess,
    plan: TranscodePlan,
    code: number | null,
    signal: NodeJS.Signals | null
  ): void {
    if (code === 0 || signal !== null) return;
    if (this.sessions.get(key) !== s || s.proc !== proc) return;
    if (s.usingFallback || !plan.fallback) {
      logger.warn('video', 'ffmpeg transcoding exited abnormally', { key, code });
      return;
    }
    logger.warn('video', 'GPU transcoding exited abnormally, retrying on the CPU', { key, code });
    this.fellBack.add(key);
    this.inits.delete(key); // init の中身もエンコーダで変わる
    s.usingFallback = true;
    // GPU の途中の出力（init.mp4 など）を混ぜない。同期なのは ensure() と同じ理由
    fs.rmSync(s.dir, { recursive: true, force: true });
    fs.mkdirSync(s.dir, { recursive: true });
    this.launch(key, s, plan);
  }

  private pause(s: Session): void {
    try {
      s.proc.kill('SIGSTOP');
    } catch {
      /* 未対応環境では無視（そのまま走り idle で停止） */
    }
    s.paused = true;
  }

  private resume(s: Session): void {
    if (!s.paused) return;
    try {
      s.proc.kill('SIGCONT');
    } catch {
      /* noop */
    }
    s.paused = false;
  }

  // 意図的に同期: ensure()/tick() の同期文脈から呼ばれる（クラス JSDoc 参照）
  private maxProduced(dir: string): number {
    let max = -1;
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      const m = /^seg_(\d+)\.m4s$/.exec(f);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return max;
  }

  private async playlistEnded(dir: string): Promise<boolean> {
    const pl = path.join(dir, 'index.m3u8');
    // 未生成(ENOENT)は正常状態なのでサイレントに「未終了」扱い
    const text = await fs.promises.readFile(pl, 'utf8').catch(() => '');
    return text.includes('#EXT-X-ENDLIST');
  }

  // 完全性判定: 次セグメントが出来ている(=当該は閉じ済み)か、変換完了(ENDLIST)。
  // SIGSTOP で書き込み途中に凍結したファイルを誤配信しないため、サイズ安定では判定しない。
  // 出来たら true、セッションが入れ替わったら false。待っている間は「使っている」と数え、
  // 上限での入れ替えで待たれていないセッションが先に止められるようにする
  private async waitForSegment(
    key: string,
    s: Session,
    index: number,
    deadline: number,
    signal?: AbortSignal
  ): Promise<boolean> {
    const file = path.join(s.dir, `seg_${index}.m4s`);
    const next = path.join(s.dir, `seg_${index + 1}.m4s`);
    while (Date.now() < deadline) {
      if (signal?.aborted) throw new HttpError(499, 'Client closed request');
      if (this.closed) throw new HttpError(503, 'Transcoder stopped');
      if (this.sessions.get(key) !== s) return false;
      s.lastAccess = Date.now();
      const ended = await this.playlistEnded(s.dir);
      if (fs.existsSync(next) || (ended && fs.existsSync(file))) return true;
      if (ended) throw new HttpError(404, 'Segment out of range');
      await sleep(120);
    }
    throw new HttpError(504, 'Transcode timeout');
  }

  private kill(key: string): void {
    const s = this.sessions.get(key);
    if (!s) return;
    this.resume(s); // 停止中プロセスにも SIGKILL は効くが念のため再開してから落とす
    s.proc.kill('SIGKILL');
    this.sessions.delete(key);
    // ディレクトリ削除のみ fire-and-forget。.transcode に起動時掃除は無く
    // 失敗時の残骸は永久に残るため、サイレントにせず warn で dir を記録する
    fs.promises
      .rm(s.dir, { recursive: true, force: true })
      .catch((err) =>
        logger.warn('video', 'Failed to delete the temporary transcoding directory', {
          dir: s.dir,
          err
        })
      );
  }

  private reapLru(): void {
    let oldest: string | null = null;
    let t = Infinity;
    for (const [key, s] of this.sessions) {
      if (s.lastAccess < t) {
        t = s.lastAccess;
        oldest = key;
      }
    }
    if (oldest) this.kill(oldest);
  }
}
