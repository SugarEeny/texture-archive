import * as fs from 'fs';
import * as path from 'path';
import { spawn } from 'child_process';
import { resolvedFfmpegPath } from './ffmpegConfig';
import { logger } from '../logger';
import { readFmp4Index, type Fmp4Index } from './fmp4Index';

const FFMPEG = resolvedFfmpegPath ?? 'ffmpeg';
/** キャッシュ全体の上限（バイト）。超えたら mtime の古い順に削除する */
const DEFAULT_MAX_BYTES = 1024 * 1024 * 1024; // 1 GiB
const TIMEOUT_FLOOR_MS = 30_000;
const TIMEOUT_PER_SEC_MS = 2_000;

export type ClipStatus = 'ready' | 'pending' | 'failed';

/**
 * クリップ生成の実行者。`args` は ffmpeg 引数（末尾が出力パス）、
 * `outPath` は生成後にそのパスへファイルが存在すべきことを示す（テスト用の
 * フェイク runner が args を解析せずに書き込み先を知れるようにするため分けて渡す）。
 */
export type ClipRunner = (args: string[], outPath: string, timeoutMs: number) => Promise<void>;

/** 生成した一時ファイルの検査（目次を読む）。既定は `readFmp4Index` */
export type ClipInspector = (tmpPath: string) => Promise<Fmp4Index>;

/** `<name>.mp4` → `<name>.json`（目次の置き場所） */
const indexNameOf = (fileName: string) => fileName.replace(/\.mp4$/, '.json');

function isFmp4Index(v: unknown): v is Fmp4Index {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Partial<Fmp4Index>;
  return (
    typeof o.periodSec === 'number' &&
    typeof o.mime === 'string' &&
    typeof o.hasBFrames === 'boolean' &&
    typeof o.init?.offset === 'number' &&
    typeof o.init?.size === 'number' &&
    Array.isArray(o.parts)
  );
}

export interface VideoClipCacheRequest {
  fileName: string;
  /** 生成が必要な時だけ呼ばれる。引数は書き込み先の一時パス */
  buildArgs: (tmpOutPath: string) => string[];
  /** buildArgs（GPU の変換）が失敗したときに一度だけ使う CPU の引数。CPU で作るなら無し */
  fallbackBuildArgs?: (tmpOutPath: string) => string[];
  /** タイムアウト算出用の窓の長さ（秒） */
  windowSec: number;
}

export interface VideoClipCache {
  request(req: VideoClipCacheRequest): Promise<{ status: ClipStatus; fileName?: string }>;
  /** 目次（<name>.json）。無い・壊れているなら null（= 未生成扱い） */
  readClipIndex(fileName: string): Promise<Fmp4Index | null>;
  /** キャッシュ済みファイルの絶対パス。mp4 と目次がそろっていなければ null */
  resolvePath(fileName: string): Promise<string | null>;
  /** 生成中/待機中のファイル名一覧（ストレージ管理の孤立掃除で除外する用） */
  listActiveNames(): string[];
}

const defaultRunner: ClipRunner = (args, _outPath, timeoutMs) =>
  new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args, { stdio: 'ignore' });
    const timer = setTimeout(() => proc.kill('SIGKILL'), timeoutMs);
    timer.unref?.();
    proc.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg clip failed (code ${code})`));
    });
  });

/**
 * A-B 区間クリップの生成結果キャッシュ（`TranscodeSessionManager` と同じ形の
 * Map + 進行中重複排除 + LRU だが、セグメント配信ではなく単一ファイル生成なので別物）。
 *
 * - 同じ fileName の生成が進行中なら起動は1回だけ（`pending` を共有）
 * - 同時生成は1本まで（HLS トランスコードと CPU を食い合わないため）。埋まっていれば
 *   何もせず `pending` を返し、次回のポーリング（別の request 呼び出し）に任せる
 * - 生成は `.tmp` へ書いて成功したら `rename`（`frameThumbnail.ts` と同じ作法）
 * - 失敗した fileName は `failed` のまま記憶する（同じ入力は同じ理由で失敗し続ける
 *   可能性が高く、無限リトライで CPU を焼かないため。A/B の再指定や content 更新で
 *   version が変わればファイル名ごと別物になるので詰まらない）
 */
export function createVideoClipCache(o: {
  dataDir: string;
  runner?: ClipRunner;
  /** テスト用: 既定 1GiB を上書きする */
  maxBytes?: number;
  /** テスト用: 生成後の検査。既定は readFmp4Index */
  inspect?: ClipInspector;
}): VideoClipCache {
  const cacheDir = path.join(o.dataDir, '.cache', 'clip');
  const runner = o.runner ?? defaultRunner;
  const maxBytes = o.maxBytes ?? DEFAULT_MAX_BYTES;
  const inspect = o.inspect ?? readFmp4Index;

  const inFlight = new Map<string, Promise<void>>();
  const failed = new Set<string>();
  let runningFileName: string | null = null;

  function ensureCacheDir(): void {
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  function fullPath(fileName: string): string {
    return path.join(cacheDir, fileName);
  }

  /** mp4 と目次を一緒に消す */
  async function removeClip(fileName: string): Promise<void> {
    await Promise.all([
      fs.promises.unlink(fullPath(fileName)).catch(() => {}),
      fs.promises.unlink(fullPath(indexNameOf(fileName))).catch(() => {})
    ]);
  }

  async function readClipIndex(fileName: string): Promise<Fmp4Index | null> {
    try {
      const v: unknown = JSON.parse(
        await fs.promises.readFile(fullPath(indexNameOf(fileName)), 'utf8')
      );
      return isFmp4Index(v) ? v : null;
    } catch {
      return null;
    }
  }

  /** mp4 があり、目次も読めるときだけ ready */
  const isReady = async (fileName: string) =>
    fs.existsSync(fullPath(fileName)) && (await readClipIndex(fileName)) !== null;

  /** 合計サイズが上限を超えていたら mtime の古い順に削除する */
  async function enforceLimit(): Promise<void> {
    const names = await fs.promises.readdir(cacheDir).catch(() => [] as string[]);
    const entries: { name: string; size: number; mtimeMs: number }[] = [];
    for (const name of names) {
      if (!name.endsWith('.mp4')) continue;
      const stat = await fs.promises.stat(fullPath(name)).catch(() => null);
      if (stat) entries.push({ name, size: stat.size, mtimeMs: stat.mtimeMs });
    }
    let total = entries.reduce((sum, e) => sum + e.size, 0);
    if (total <= maxBytes) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const e of entries) {
      if (total <= maxBytes) break;
      await removeClip(e.name);
      total -= e.size;
    }
  }

  async function generate(req: VideoClipCacheRequest): Promise<void> {
    ensureCacheDir();
    const outPath = fullPath(req.fileName);
    const tmpPath = `${outPath}.tmp`;
    const indexPath = fullPath(indexNameOf(req.fileName));
    const indexTmpPath = `${indexPath}.tmp`;
    const timeoutMs = Math.max(TIMEOUT_FLOOR_MS, req.windowSec * TIMEOUT_PER_SEC_MS);
    /** 生成 → 検査。B フレームあり / H.264 以外は失敗扱い（断片単位で独立に追記できないため） */
    const runAndInspect = async (args: string[]): Promise<Fmp4Index> => {
      await runner(args, tmpPath, timeoutMs);
      const index = await inspect(tmpPath);
      if (index.hasBFrames) throw new Error('クリップに B フレームが含まれる');
      if (index.mime === null) throw new Error('クリップの映像が H.264 ではない');
      return index;
    };
    try {
      let index: Fmp4Index;
      try {
        index = await runAndInspect(req.buildArgs(tmpPath));
      } catch (err) {
        if (!req.fallbackBuildArgs) throw err;
        logger.warn('video', 'GPU clip generation failed, retrying on the CPU', {
          fileName: req.fileName,
          err
        });
        await fs.promises.unlink(tmpPath).catch(() => {});
        index = await runAndInspect(req.fallbackBuildArgs(tmpPath));
      }
      // 目次を先に置く。ready は mp4 と目次の両方がそろった時なので、mp4 の rename が最後
      await fs.promises.writeFile(indexTmpPath, JSON.stringify(index));
      await fs.promises.rename(indexTmpPath, indexPath);
      await fs.promises.rename(tmpPath, outPath);
      await enforceLimit();
    } catch (err) {
      await fs.promises.unlink(tmpPath).catch(() => {});
      await fs.promises.unlink(indexTmpPath).catch(() => {});
      await fs.promises.unlink(indexPath).catch(() => {});
      failed.add(req.fileName);
      logger.error('video', 'Failed to generate a clip', { fileName: req.fileName, err });
      throw err;
    }
  }

  return {
    async request(req) {
      if (await isReady(req.fileName)) {
        return { status: 'ready', fileName: req.fileName };
      }
      if (failed.has(req.fileName)) {
        return { status: 'failed', fileName: req.fileName };
      }
      if (inFlight.has(req.fileName)) {
        return { status: 'pending', fileName: req.fileName };
      }
      if (runningFileName !== null) {
        // 同時生成は1本まで。埋まっていれば起動せず、次のポーリングに任せる
        return { status: 'pending', fileName: req.fileName };
      }

      runningFileName = req.fileName;
      // 目次の無い mp4（旧形式・中断の残り）は未生成扱い。残骸を消して作り直す
      await removeClip(req.fileName);
      const task = generate(req)
        .catch(() => {
          /* failed 状態は failed セットで表現済み。ここでは握りつぶし呼び出し元へ伝播させない */
        })
        .finally(() => {
          inFlight.delete(req.fileName);
          if (runningFileName === req.fileName) runningFileName = null;
        });
      inFlight.set(req.fileName, task);
      return { status: 'pending', fileName: req.fileName };
    },
    readClipIndex,
    async resolvePath(fileName) {
      return (await isReady(fileName)) ? fullPath(fileName) : null;
    },
    listActiveNames() {
      return [...inFlight.keys()];
    }
  };
}
