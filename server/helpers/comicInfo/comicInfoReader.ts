// cbz 内の ComicInfo.xml を読み、実際の画像枚数と突き合わせて検証する。
// ページ配信より低頻度だが zip を開き直すため、結果を stat スタンプ付き LRU でキャッシュする。
import * as fs from 'fs';
import path from 'path';
import { ZipReader, BlobReader, TextWriter, type Entry, type FileEntry } from '@zip.js/zip.js';
import { parseComicInfo, type ComicInfoData } from './parseComicInfo';
import { classifyComicInfoOwner } from './comicInfoVocabulary';
import type { ComicInfoExisting } from './comicInfoSource';
import { logger } from '../logger';
import { MAX_COMIC_INFO_BYTES } from '../archiveLimits';

export type ComicInfoUnavailableReason = 'not-found' | 'parse-error' | 'page-count-mismatch';

export type ComicInfoReadResult =
  { ok: true; data: ComicInfoData } | { ok: false; reason: ComicInfoUnavailableReason };

function isFileEntry(e: Entry): e is FileEntry {
  return !e.directory && 'getData' in e;
}

/** フォルダ配下に置かれている cbz もあるためベースネームで照合する */
function isComicInfoEntry(e: Entry): boolean {
  return isFileEntry(e) && path.basename(e.filename).toLowerCase() === 'comicinfo.xml';
}

/** 壊れた zip / 読めないファイルは「メタデータ無し」と同じ扱いに縮退する */
async function readComicInfoXml(filePath: string): Promise<string | null> {
  let reader: ZipReader<Blob> | null = null;
  try {
    const blob = await fs.openAsBlob(filePath);
    reader = new ZipReader(new BlobReader(blob));
    const entries = await reader.getEntries();
    const target = entries.find(isComicInfoEntry);
    if (!target || !isFileEntry(target)) return null;
    // 文字列としてメモリに載せるので、宣言サイズで先に弾く（zip.js は宣言を超えて展開しない）
    if (target.uncompressedSize > MAX_COMIC_INFO_BYTES) {
      logger.warn('comicInfo', 'ComicInfo.xml is too large, skipped', {
        filePath,
        size: target.uncompressedSize
      });
      return null;
    }
    return await target.getData(new TextWriter());
  } catch {
    return null;
  } finally {
    await reader?.close().catch(() => {});
  }
}

/**
 * ページ番号のズレた表示制御を見せるより、丸ごと無視して従来の自動判定に
 * 戻す方が安全なため、少しでも辻褄が合わなければ不採用にする。
 */
function isConsistent(data: ComicInfoData, imageCount: number): boolean {
  if (data.pages.length === 0) return false;
  if (data.pageCount !== null && data.pageCount !== imageCount) return false;
  for (const page of data.pages) {
    if (page.image >= imageCount) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// パース結果キャッシュ
// キャッシュするのは zip 読み取り + XML パースまで。整合性検証は imageCount に
// 依存するため必ず毎回評価する（同じ cbz でも枚数が変われば判定が変わる）。
// stat スタンプ（mtimeMs-size）で cbz の差し替えを検知して無効化する。
// ---------------------------------------------------------------------------

export const COMIC_INFO_CACHE_MAX = 20;

type ParsedComicInfo =
  { ok: true; data: ComicInfoData } | { ok: false; reason: 'not-found' | 'parse-error' };

const comicInfoCache = new Map<string, { stamp: string; parsed: ParsedComicInfo }>();

/** テスト専用: キャッシュをクリアする */
export function resetComicInfoCacheForTest(): void {
  comicInfoCache.clear();
}

/** テスト専用: キャッシュの現在サイズを返す */
export function _comicInfoCacheSizeForTest(): number {
  return comicInfoCache.size;
}

async function parseCached(filePath: string): Promise<ParsedComicInfo> {
  let stamp: string | null = null;
  try {
    const stat = await fs.promises.stat(filePath);
    stamp = `${stat.mtimeMs}-${stat.size}`;
  } catch {
    return { ok: false, reason: 'not-found' };
  }

  const cached = comicInfoCache.get(filePath);
  if (cached && cached.stamp === stamp) {
    // LRU: ヒット時は末尾へ移動して最近使用を記録
    comicInfoCache.delete(filePath);
    comicInfoCache.set(filePath, cached);
    return cached.parsed;
  }

  const xml = await readComicInfoXml(filePath);
  const data = xml === null ? null : parseComicInfo(xml);
  const parsed: ParsedComicInfo =
    xml === null
      ? { ok: false, reason: 'not-found' }
      : data === null
        ? { ok: false, reason: 'parse-error' }
        : { ok: true, data };

  comicInfoCache.delete(filePath);
  if (comicInfoCache.size >= COMIC_INFO_CACHE_MAX) {
    const oldest = comicInfoCache.keys().next().value;
    if (oldest !== undefined) comicInfoCache.delete(oldest);
  }
  comicInfoCache.set(filePath, { stamp, parsed });
  return parsed;
}

export async function readComicInfo(
  filePath: string,
  imageCount: number
): Promise<ComicInfoReadResult> {
  const parsed = await parseCached(filePath);
  if (!parsed.ok) return parsed;
  const data = parsed.data;

  if (!isConsistent(data, imageCount)) {
    logger.warn('comicInfo', 'ComicInfo.xml page count does not match the archive, ignored', {
      filePath,
      imageCount,
      pageCount: data.pageCount,
      pages: data.pages.length
    });
    return { ok: false, reason: 'page-count-mismatch' };
  }

  return { ok: true, data };
}

/**
 * 既存 ComicInfo.xml の書き出し元を見分ける（Phase 3: 上書き可否の判定用）。
 * ページ数との整合性検証（isConsistent）は通さない — PageCount が実枚数とズレていても
 * <Notes> は読めるため、分類にはそれで十分（キャッシュ済みのパース結果を再利用できる）。
 */
export async function readComicInfoExisting(filePath: string): Promise<ComicInfoExisting> {
  const parsed = await parseCached(filePath);
  if (!parsed.ok) return parsed.reason === 'not-found' ? 'none' : 'foreign';
  return classifyComicInfoOwner(parsed.data.notes);
}

/**
 * 書き込み直後の一時ファイルを検証する用途のため、パース結果 LRU を経由しない
 * （呼び出し頻度が低く、キャッシュに載せると本来のページ配信用エントリを押し出してしまう）。
 */
export async function verifyComicInfoConsistency(
  filePath: string,
  imageCount: number
): Promise<boolean> {
  const xml = await readComicInfoXml(filePath);
  if (xml === null) return false;
  const data = parseComicInfo(xml);
  if (data === null) return false;
  return isConsistent(data, imageCount);
}
