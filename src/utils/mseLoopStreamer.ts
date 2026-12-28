/**
 * video 要素 1 つに MSE（iOS は ManagedMediaSource）を付けて区間ループを継ぎ目なしで流し、外す。
 * React 非依存。流し込みの実行は mseLoopFeeder、計画は mseLoopPlan が担い、ここでは
 * MediaSource の生成・video への付け外し・イベント配線・タイマー・前面復帰の待ちだけを持つ。
 * 原本への付け直しは呼び出し側の責務（detach は src を外すだけ）。
 */
import {
  createMseLoopFeeder,
  type FeederFatalReason,
  type FeederSourceBuffer
} from './mseLoopFeeder';
import { shouldResumePlayback, type LoopPart, type TimeRange } from './mseLoopPlan';
import { iterationAt } from './loopTimeline';
import { getMseConstructor } from './mseLoopSupport';

export type StreamerFatalReason =
  FeederFatalReason | 'video-error' | 'sourceopen-timeout' | 'add-source-buffer';

/** MediaSource の duration（1 週間ぶん。ループの周回はこれで尽きない） */
const LOOP_DURATION_SEC = 7 * 24 * 3600;

type RemovedRanges = { length: number; start(i: number): number; end(i: number): number };

/**
 * 再生位置より先（先読みしたぶん）が消されたか。付け直すのはその時だけ。
 * WebKit は自分の remove（後ろの掃除）にも bufferedchange を出すので、それで付け直すと
 * 再生中の断片から取り直して上書きし、断片ごとに途切れる。追記だけの通知は removedRanges が空
 */
function removedAhead(removed: RemovedRanges | undefined, mediaNow: number): boolean {
  if (!removed) return false;
  for (let i = 0; i < removed.length; i += 1) {
    if (removed.end(i) > mediaNow) return true;
  }
  return false;
}

export interface MseLike extends EventTarget {
  readyState: string;
  duration: number;
  addSourceBuffer(mime: string): FeederSourceBuffer & EventTarget;
}
export type MseCtor = new () => MseLike;
export interface MseEnv {
  MediaSource?: MseCtor;
  ManagedMediaSource?: MseCtor;
  URL?: { createObjectURL(o: MseLike): string; revokeObjectURL(u: string): void };
}

export interface AttachMseLoopOptions {
  video: HTMLVideoElement;
  clip: { periodSec: number; parts: LoopPart[]; mime: string };
  fetchInit: (signal: AbortSignal) => Promise<ArrayBuffer>;
  fetchPart: (partIndex: number, signal: AbortSignal) => Promise<ArrayBuffer>;
  /** 1 回だけ呼ぶ。呼ばれたら呼び出し側が detach して保険（シーク方式）へ戻す */
  onFatal: (reason: StreamerFatalReason) => void;
  /** 周回が増えたとき（0 始まりの周回番号） */
  onIteration?: (iteration: number) => void;
  /**
   * abort されたら同期的に detach する。attach の Promise が解決する前でも外せるので、
   * 呼び出し側の cleanup 直後に別の src を付けても、遅れた detach に剥がされない
   */
  signal?: AbortSignal;
  /** テスト用。省略時は window */
  env?: MseEnv;
}

/** sourceopen を待つ上限。通常は数十 ms で来るので、来ないなら MSE が使えない環境とみなす */
const SOURCEOPEN_TIMEOUT_MS = 5000;
/** tick の間隔（timeupdate に加えて回す。背面や一時停止中でも先読みを進める） */
const TICK_INTERVAL_MS = 250;
/** 前面復帰で先読みが溜まるのを待つ上限。超えたら諦めて play を試みる */
const RESUME_WAIT_MAX_MS = 5000;

const toRanges = (b: FeederSourceBuffer['buffered']): TimeRange[] =>
  Array.from({ length: b.length }, (_, i) => ({ start: b.start(i), end: b.end(i) }));

export async function attachMseLoop(opts: AttachMseLoopOptions): Promise<{ detach(): void }> {
  const { video, clip } = opts;
  const env = opts.env ?? (window as unknown as MseEnv);
  const Ctor = getMseConstructor(env);
  const managed = Boolean(env.ManagedMediaSource);
  const urlApi = env.URL ?? (URL as unknown as NonNullable<MseEnv['URL']>);
  const offs: (() => void)[] = [];
  const savedRemote = video.disableRemotePlayback;
  let detached = false;
  let fatalFired = false;
  let url: string | null = null;
  let feeder: ReturnType<typeof createMseLoopFeeder> | null = null;
  let abortSetup: () => void = () => {};
  const aborted = new Promise<'aborted'>((r) => (abortSetup = () => r('aborted')));

  const fatal = (reason: StreamerFatalReason) => {
    if (fatalFired || detached) return;
    fatalFired = true;
    opts.onFatal(reason);
  };
  const on = (target: EventTarget, type: string, fn: (e: Event) => void) => {
    target.addEventListener(type, fn);
    offs.push(() => target.removeEventListener(type, fn));
  };
  const detach = () => {
    if (detached) return;
    detached = true;
    abortSetup();
    feeder?.dispose();
    offs.forEach((off) => off());
    if (url) urlApi.revokeObjectURL(url);
    video.removeAttribute('src');
    video.load();
    if (managed) video.disableRemotePlayback = savedRemote;
  };
  const handle = { detach };
  if (opts.signal?.aborted) return handle; // 何も付けていないので外すものも無い
  opts.signal?.addEventListener('abort', detach, { once: true });
  if (!Ctor) return (fatal('add-source-buffer'), handle);

  if (managed) video.disableRemotePlayback = true;
  const ms = new Ctor();
  url = urlApi.createObjectURL(ms);
  const opened = new Promise<'open'>((r) => on(ms, 'sourceopen', () => r('open')));
  video.src = url;
  on(video, 'error', () => fatal('video-error'));
  const timeout = new Promise<'timeout'>((r) => {
    const id = setTimeout(() => r('timeout'), SOURCEOPEN_TIMEOUT_MS);
    offs.push(() => clearTimeout(id));
  });
  const result = await Promise.race([opened, timeout, aborted]);
  if (result === 'timeout') return (fatal('sourceopen-timeout'), handle);
  if (result === 'aborted') return handle;

  let sb: FeederSourceBuffer & EventTarget;
  try {
    sb = ms.addSourceBuffer(clip.mime);
  } catch {
    return (fatal('add-source-buffer'), handle);
  }
  // duration は追記した範囲の端までしか伸びず、ブラウザは currentTime をそこへクランプする。
  // 無限にしても効かない（仕様上 duration が無限だと seekable = buffered になり、先読みの端で止まる）。
  // 十分に長い有限値にして、先読みより先へのシークも区間外へのシーク（原本へ戻る判定）も通す
  ms.duration = LOOP_DURATION_SEC;
  const now = () => video.currentTime;
  const f = createMseLoopFeeder({
    sourceBuffer: sb,
    index: { periodSec: clip.periodSec, parts: clip.parts },
    fetchInit: opts.fetchInit,
    fetchPart: opts.fetchPart,
    getMediaNow: now,
    onFatal: fatal
  });
  feeder = f;

  // 前面復帰: 先読みが溜まるまで再生を止めておく（ロック解除直後に鳴って止まるのを繰り返す対策）
  let resumeStartedAt: number | null = null;
  const finishResume = () => {
    resumeStartedAt = null;
    if (!detached) video.play()?.catch(() => {});
  };
  const checkResume = () => {
    if (resumeStartedAt === null) return;
    const ready = shouldResumePlayback(toRanges(sb.buffered), now()).ready;
    if (ready || Date.now() - resumeStartedAt >= RESUME_WAIT_MAX_MS) finishResume();
  };
  on(video, 'canplaythrough', () => resumeStartedAt !== null && finishResume());
  on(document, 'visibilitychange', () => {
    if (document.visibilityState !== 'visible' || video.paused || resumeStartedAt !== null) return;
    resumeStartedAt = Date.now();
    video.pause();
    void f.tick();
    checkResume();
  });

  let lastIteration = 0;
  const seg = { startSec: 0, endSec: clip.periodSec, periodSec: clip.periodSec };
  on(video, 'timeupdate', () => {
    void f.tick();
    const k = iterationAt(now(), seg);
    if (k > lastIteration) opts.onIteration?.(k);
    lastIteration = k;
  });
  on(video, 'seeking', () => {
    f.resync();
    void f.tick();
  });
  const timer = setInterval(() => {
    void f.tick();
    checkResume();
  }, TICK_INTERVAL_MS);
  offs.push(() => clearInterval(timer));
  on(sb, 'bufferedchange', (e) => {
    const removed = (e as Event & { removedRanges?: RemovedRanges }).removedRanges;
    if (removedAhead(removed, video.currentTime)) f.resync();
  });
  if (managed) {
    on(ms, 'endstreaming', () => f.pause());
    on(ms, 'startstreaming', () => {
      f.resume();
      void f.tick();
    });
  }

  await f.start();
  return handle;
}
