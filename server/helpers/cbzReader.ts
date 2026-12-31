import * as fs from 'fs';
import path from 'path';
import {
  ZipReader,
  BlobReader,
  Uint8ArrayWriter,
  type Entry,
  type FileEntry
} from '@zip.js/zip.js';
import { isImageFileName } from './storage';
import { archiveOpenSemaphore } from './archiveEntries';
import { assertEntryReadable } from './archiveLimits';
import { withSem } from './storage/usage/walk';

function isFileEntry(e: Entry): e is FileEntry {
  return !e.directory && 'getData' in e;
}

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp'
};

async function openCbzReader(filePath: string): Promise<ZipReader<Blob>> {
  const blob = await fs.openAsBlob(filePath);
  return new ZipReader(new BlobReader(blob));
}

// ---------------------------------------------------------------------------
// ソート順キャッシュ
// readCbzPage はビューアからページ単位で呼ばれ、毎回 zip を開き直すため、
// 全エントリの filter + numeric sort（O(n log n)）が各ページ取得ごとに発生していた。
// ソート済みファイル名リスト（string[]）を LRU キャッシュし、stat スタンプ
// （mtimeMs-size）で書き換えを検知して無効化する。
// 注意: FileEntry はリクエスト終了時に close されるリーダーに紐づくため、
// エントリオブジェクト自体は絶対にキャッシュしない（ファイル名のみ）。
// ---------------------------------------------------------------------------

const CBZ_SORT_CACHE_MAX = 20;
const cbzSortCache = new Map<string, { stamp: string; names: string[] }>();

/** テスト専用: ソート順キャッシュをクリアする */
export function resetCbzSortCacheForTest(): void {
  cbzSortCache.clear();
}

/** テスト専用: ソート順キャッシュの現在サイズを返す */
export function _cbzSortCacheSizeForTest(): number {
  return cbzSortCache.size;
}

/** 既存のソート規約: ベースネームの numeric localeCompare 昇順 */
function sortImageEntries(entries: Entry[]): FileEntry[] {
  return entries
    .filter(isFileEntry)
    .filter((e) => isImageFileName(path.basename(e.filename)))
    .sort((a, b) =>
      path
        .basename(a.filename)
        .localeCompare(path.basename(b.filename), undefined, { numeric: true })
    );
}

async function listImageEntries(reader: ZipReader<Blob>, filePath: string): Promise<FileEntry[]> {
  const stat = await fs.promises.stat(filePath);
  const stamp = `${stat.mtimeMs}-${stat.size}`;
  const entries = await reader.getEntries();

  const cached = cbzSortCache.get(filePath);
  if (cached && cached.stamp === stamp) {
    const byName = new Map<string, FileEntry>();
    for (const e of entries) {
      if (isFileEntry(e)) byName.set(e.filename, e);
    }
    const mapped: FileEntry[] = [];
    let complete = true;
    for (const name of cached.names) {
      const entry = byName.get(name);
      if (!entry) {
        // キャッシュ名が zip に存在しない場合は全再計算へフォールバック
        complete = false;
        break;
      }
      mapped.push(entry);
    }
    if (complete) {
      // LRU: ヒット時は末尾へ移動して最近使用を記録
      cbzSortCache.delete(filePath);
      cbzSortCache.set(filePath, cached);
      return mapped;
    }
  }

  const images = sortImageEntries(entries);
  cbzSortCache.delete(filePath);
  if (cbzSortCache.size >= CBZ_SORT_CACHE_MAX) {
    const oldest = cbzSortCache.keys().next().value;
    if (oldest !== undefined) cbzSortCache.delete(oldest);
  }
  cbzSortCache.set(filePath, { stamp, names: images.map((e) => e.filename) });
  return images;
}

export type CbzPageResult = { buffer: Buffer; mimeType: string };

/** Uint8Array を Buffer として使う。Buffer.from(u8) は丸ごとコピーするので、同じメモリを指す */
function asBuffer(u8: Uint8Array): Buffer {
  return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength);
}

/**
 * 1 ページ読む。開いてから閉じるまでを archiveOpenSemaphore で囲み、
 * ページ API が同時に何本来ても、メモリに載るエントリの数に上限を持たせる。
 * 宣言サイズが上限（MAX_ENTRY_READ_BYTES）を超えるエントリは ArchiveEntryTooLargeError（413）。
 */
export async function readCbzPage(filePath: string, entryIndex: number): Promise<CbzPageResult> {
  if (!Number.isInteger(entryIndex) || entryIndex < 0) {
    throw new Error(`entryIndex must be a non-negative integer (got ${entryIndex})`);
  }
  return withSem(archiveOpenSemaphore, () => readCbzPageUnlimited(filePath, entryIndex));
}

async function readCbzPageUnlimited(filePath: string, entryIndex: number): Promise<CbzPageResult> {
  const reader = await openCbzReader(filePath);
  try {
    const images = await listImageEntries(reader, filePath);
    if (entryIndex >= images.length) {
      throw new Error(`entryIndex ${entryIndex} out of range (images=${images.length})`);
    }
    const target = images[entryIndex];
    assertEntryReadable(target);
    const u8 = await target.getData(new Uint8ArrayWriter());
    const ext = path.extname(target.filename).toLowerCase();
    return { buffer: asBuffer(u8), mimeType: MIME_BY_EXT[ext] ?? 'application/octet-stream' };
  } finally {
    await reader.close().catch(() => {});
  }
}

export async function countCbzImagePages(filePath: string): Promise<number | null> {
  let reader: ZipReader<Blob> | null = null;
  try {
    reader = await openCbzReader(filePath);
    const images = await listImageEntries(reader, filePath);
    return images.length;
  } catch {
    return null;
  } finally {
    await reader?.close().catch(() => {});
  }
}

/** cbz 内の画像エントリのベースネームを numeric sort 順で返す（バッファは読まない） */
export async function listCbzImageNames(filePath: string): Promise<string[]> {
  const reader = await openCbzReader(filePath);
  try {
    const images = await listImageEntries(reader, filePath);
    return images.map((e) => path.basename(e.filename));
  } finally {
    await reader.close().catch(() => {});
  }
}

/** cbz 内の画像エントリのフルパスを、ページ順（ベースネーム numeric）で返す。ネストした entry を名前で引くための入口 */
export async function listCbzImageEntryNames(filePath: string): Promise<string[]> {
  const reader = await openCbzReader(filePath);
  try {
    const images = await listImageEntries(reader, filePath);
    return images.map((e) => e.filename);
  } finally {
    await reader.close().catch(() => {});
  }
}

/** cbz 内の画像の、展開した後の大きさ（書庫の目次に書いてある値。画像そのものは読まない） */
export async function listCbzImageSizes(filePath: string): Promise<number[]> {
  const reader = await openCbzReader(filePath);
  try {
    const images = await listImageEntries(reader, filePath);
    return images.map((e) => e.uncompressedSize);
  } finally {
    await reader.close().catch(() => {});
  }
}

export async function* iterateCbzImageBuffers(
  filePath: string
): AsyncGenerator<{ name: string; buffer: Buffer }> {
  const reader = await openCbzReader(filePath);
  try {
    const images = await listImageEntries(reader, filePath);
    for (const entry of images) {
      assertEntryReadable(entry);
      const u8 = await entry.getData(new Uint8ArrayWriter());
      yield { name: path.basename(entry.filename), buffer: asBuffer(u8) };
    }
  } finally {
    await reader.close().catch(() => {});
  }
}
