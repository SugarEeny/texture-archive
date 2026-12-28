/**
 * 束のディレクトリ（`data/.inbox/files/<setId>/`）をディスク上で読む・消すヘルパー。
 *
 * どの位置が届いたかは DB に持たず、置き場のファイルの有無で判断する（並列の受信が同じ行を
 * 読み書きして競合しないように）。その判定をここ 1 か所に置き、宣言側（remaining）と
 * 受信側（完了判定）で規則がずれないようにする。
 */

import fs from 'fs';
import { logger } from '../../logger';
import { fileSetDir, storedFilePrefix } from './fileSetPaths';

const LOG_MOD = 'inbox/fileSetDisk';

/** 0 始まりの全位置 */
export function allPositions(fileCount: number): number[] {
  return Array.from({ length: fileCount }, (_, i) => i);
}

/** 束ディレクトリの中身から、まだ届いていない位置を調べる（拡張子は問わず接頭辞だけ見る） */
export async function computeRemaining(dir: string, fileCount: number): Promise<number[]> {
  let names: string[];
  try {
    names = await fs.promises.readdir(dir);
  } catch (err) {
    // ディレクトリが無ければ何も届いていない（作成直後・rm 後の想定外の呼び出し）
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return allPositions(fileCount);
    throw err;
  }
  const remaining: number[] = [];
  for (let i = 0; i < fileCount; i++) {
    if (!names.some((name) => name.startsWith(storedFilePrefix(i)))) remaining.push(i);
  }
  return remaining;
}

/** 束ディレクトリを消す。DB は確定済みの前提なので、失敗しても warn だけ残して続行する */
export async function removeFileSetDir(dataDir: string, setId: number): Promise<void> {
  const dir = fileSetDir(dataDir, setId);
  try {
    await fs.promises.rm(dir, { recursive: true, force: true });
  } catch (err) {
    logger.warn(LOG_MOD, 'Failed to delete a file set directory', { setId, dir, err });
  }
}
