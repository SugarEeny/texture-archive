import * as fs from 'fs';
import * as path from 'path';
import { logger } from '../../logger';
import { defaultPeaksRunner, type PeaksRunner } from './peaksRunner';

/** キャッシュ全体の上限（バイト）。超えたら mtime の古い順に削除する */
const DEFAULT_MAX_BYTES = 256 * 1024 * 1024;
const TIMEOUT_FLOOR_MS = 60_000;
/** 音声 1 秒あたりに許す時間。デコードは実時間よりずっと速いので十分余裕を見る */
const TIMEOUT_PER_SEC_MS = 1_000;

export type PeaksCacheStatus = 'ready' | 'pending' | 'failed';

export interface PeaksCacheRequest {
  fileName: string;
  /** ffmpeg 引数（PCM を標準出力へ） */
  args: string[];
  /** タイムアウト算出用の音声の長さ（秒）。不明なら 0 */
  durationSec: number;
}

export interface PeaksCache {
  request(req: PeaksCacheRequest): Promise<{ status: PeaksCacheStatus }>;
  /** 生成済みファイルの絶対パス。無ければ null */
  resolvePath(fileName: string): Promise<string | null>;
  /** 生成中のファイル名（ストレージ管理の孤立掃除で除外する用） */
  listActiveNames(): string[];
}

/** キャッシュのファイル名。updatedAt が変わると別名になり古い版は上限で掃除される */
export function peaksFileName(o: {
  contentId: number;
  fileIndex: number;
  audioIndex: number;
  updatedAtMs: number;
}): string {
  return `${o.contentId}_${o.fileIndex}_a${o.audioIndex}_${o.updatedAtMs}.peaks`;
}

/** name クエリの許容形（peaksFileName の形だけ通す。パス traversal 不可） */
const SAFE_NAME_RE = /^(\d+)_\d+_a\d+_\d+\.peaks$/;

/** 安全な名前ならそれが属する contentId を返す。不正は null */
export function contentIdOfPeaksName(name: string): number | null {
  const m = SAFE_NAME_RE.exec(name);
  return m ? Number(m[1]) : null;
}

/**
 * 全体 peaks の生成結果キャッシュ（server/helpers/video/clipCache.ts と同型）。
 * - 同じ fileName の生成は 1 回だけ（進行中は pending を共有）
 * - 同時生成は 1 本まで。埋まっていれば起動せず pending を返し、次のポーリングに任せる
 * - `.tmp` へ書いて rename。失敗した fileName は failed のまま記憶する
 */
export function createPeaksCache(o: {
  dataDir: string;
  runner?: PeaksRunner;
  /** テスト用: 既定 256MB を上書きする */
  maxBytes?: number;
}): PeaksCache {
  const cacheDir = path.join(o.dataDir, '.cache', 'peaks');
  const runner = o.runner ?? defaultPeaksRunner;
  const maxBytes = o.maxBytes ?? DEFAULT_MAX_BYTES;

  const inFlight = new Map<string, Promise<void>>();
  const failed = new Set<string>();
  let running: string | null = null;

  const fullPath = (name: string) => path.join(cacheDir, name);
  const exists = (name: string) =>
    fs.promises.access(fullPath(name)).then(
      () => true,
      () => false
    );

  async function enforceLimit(): Promise<void> {
    const names = await fs.promises.readdir(cacheDir).catch(() => [] as string[]);
    const entries: { name: string; size: number; mtimeMs: number }[] = [];
    for (const name of names) {
      if (!name.endsWith('.peaks')) continue;
      const stat = await fs.promises.stat(fullPath(name)).catch(() => null);
      if (stat) entries.push({ name, size: stat.size, mtimeMs: stat.mtimeMs });
    }
    let total = 0;
    for (const e of entries) total += e.size;
    if (total <= maxBytes) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const e of entries) {
      if (total <= maxBytes) break;
      await fs.promises.unlink(fullPath(e.name)).catch(() => {});
      total -= e.size;
    }
  }

  async function generate(req: PeaksCacheRequest): Promise<void> {
    await fs.promises.mkdir(cacheDir, { recursive: true });
    const outPath = fullPath(req.fileName);
    const tmpPath = `${outPath}.tmp`;
    const timeoutMs = Math.max(TIMEOUT_FLOOR_MS, req.durationSec * TIMEOUT_PER_SEC_MS);
    try {
      await runner({ args: req.args, outPath: tmpPath, timeoutMs });
      await fs.promises.rename(tmpPath, outPath);
      await enforceLimit();
    } catch (err) {
      await fs.promises.unlink(tmpPath).catch(() => {});
      failed.add(req.fileName);
      logger.error('peaks', 'Failed to generate waveform peaks', { fileName: req.fileName, err });
      throw err;
    }
  }

  return {
    async request(req) {
      if (await exists(req.fileName)) return { status: 'ready' };
      if (failed.has(req.fileName)) return { status: 'failed' };
      if (inFlight.has(req.fileName) || running !== null) return { status: 'pending' };
      running = req.fileName;
      const task = generate(req)
        .catch(() => {
          /* failed は failed セットで表現済み */
        })
        .finally(() => {
          inFlight.delete(req.fileName);
          if (running === req.fileName) running = null;
        });
      inFlight.set(req.fileName, task);
      return { status: 'pending' };
    },
    async resolvePath(name) {
      return (await exists(name)) ? fullPath(name) : null;
    },
    listActiveNames() {
      return [...inFlight.keys()];
    }
  };
}
