import * as fs from 'fs';
import * as path from 'path';
import { measureTree, ScanSemaphore, SCAN_CONCURRENCY, withSem } from './walk';

/** data 直下の HLS トランスコード一時ディレクトリ名 */
export const TRANSCODE_DIR_NAME = '.transcode';

/**
 * 孤立とみなすまでの経過時間。
 * TranscodeSessionManager の IDLE_MS は 20 秒なので 5 分は十分なマージン。
 */
export const TRANSCODE_STALE_MS = 5 * 60_000;

export interface TranscodeLeftover {
  /** .transcode 直下のディレクトリ名 */
  name: string;
  bytes: number;
}

/**
 * 二重の安全弁で孤立を判定する。
 * ①manager がアクティブに保持している dir は除外（ffmpeg が SIGSTOP で一時停止中だと
 *   mtime が進まないため、時間だけでは再生中のセッションを守れない）
 * ②その上で十分に古いものだけを対象にする（kill 直後の rm と競合しないため）
 */
export function isStaleTranscodeDir(input: {
  name: string;
  activeDirs: Set<string>;
  mtimeMs: number;
  now: number;
}): boolean {
  if (input.activeDirs.has(input.name)) return false;
  return input.now - input.mtimeMs >= TRANSCODE_STALE_MS;
}

/** .transcode 配下の孤立セッション一覧 */
export async function listTranscodeLeftovers(
  dataDir: string,
  activeDirs: Set<string>,
  now: number = Date.now()
): Promise<{ items: TranscodeLeftover[] }> {
  const root = path.join(dataDir, TRANSCODE_DIR_NAME);
  const entries = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => null);
  if (!entries) return { items: [] };

  const sem = new ScanSemaphore(SCAN_CONCURRENCY);
  const found = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory())
      .map(async (entry) => {
        const abs = path.join(root, entry.name);
        const stats = await withSem(sem, () => fs.promises.stat(abs).catch(() => null));
        if (!stats) return null;
        if (!isStaleTranscodeDir({ name: entry.name, activeDirs, mtimeMs: stats.mtimeMs, now })) {
          return null;
        }
        return { name: entry.name, bytes: await measureTree(abs, sem) };
      })
  );

  return { items: found.filter((item): item is TranscodeLeftover => item !== null) };
}
