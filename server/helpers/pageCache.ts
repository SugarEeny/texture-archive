import * as fs from 'fs';
import * as path from 'path';
import type { PageQuality } from './pageQuality';

/**
 * ページキャッシュ全体のルート。
 * 一括削除は contentId を列挙せずここを丸ごと消す（DB 行が消えた作品のキャッシュは
 * clearPageCache では到達できず、従来は永久に残っていた）。
 */
export function getPageCacheRoot(dataDir: string): string {
  return path.join(dataDir, '.cache', 'page');
}

export function getPageCacheDir(dataDir: string, contentId: number): string {
  return path.join(getPageCacheRoot(dataDir), String(contentId));
}

export function getPageCachePath(
  dataDir: string,
  contentId: number,
  n: number,
  q: PageQuality
): string {
  return path.join(getPageCacheDir(dataDir, contentId), `${n}-${q}.webp`);
}

export async function readPageCache(
  dataDir: string,
  contentId: number,
  n: number,
  q: PageQuality
): Promise<Buffer | null> {
  try {
    return await fs.promises.readFile(getPageCachePath(dataDir, contentId, n, q));
  } catch {
    return null;
  }
}

export async function writePageCache(
  dataDir: string,
  contentId: number,
  n: number,
  q: PageQuality,
  buf: Buffer
): Promise<void> {
  const file = getPageCachePath(dataDir, contentId, n, q);
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.writeFile(file, buf);
}

export async function clearPageCache(dataDir: string, contentId: number): Promise<void> {
  await fs.promises.rm(getPageCacheDir(dataDir, contentId), { recursive: true, force: true });
}
