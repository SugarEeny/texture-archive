import * as fs from 'fs';
import path from 'path';
import { isArchiveFile } from '../archiveEntries';
import { countCbzImagePages, readCbzPage } from '../cbzReader';
import { HttpError } from '../HttpError';
import { openSharp } from '../openSharp';
import type { PrismaClient } from '../prismaClient';
import { isImageFileName } from '../storage';
import type { ImportFile } from './groupImportUnits';
import type { FolderImportItemDetailDto } from './importDtoTypes';
import { toImportItemDtos } from './importItemQueries';
import { resolveImportPath } from './importRoot';
import { createImportUnitFiles, type ImportUnitFiles } from './importUnitFiles';
import { loadImportTargets } from './loadImportTargets';
import { createKnownIdResolver } from './matchImportUnits';
import type { ResolveKnownId } from './parseImportName';

const MAX_LISTED_FILES = 500;
const MAX_SAMPLES = 4;
const SAMPLE_LONG_EDGE = 320;
const LOOKUP_TTL_MS = 60_000;

/** 1 作品の構成（本体・バリアントなど）を並べて見せるので、その数より少し多く覚える */
const MAX_LOOKUPS = 16;

/** 最近開いた件のファイル。見本は 1 件につき数枚が続けて来るので、そのつどフォルダを読み直さない */
const lookups = new Map<string, { at: number; files: ImportFile[] }>();

function rememberLookup(key: string, files: ImportFile[]): void {
  lookups.delete(key);
  lookups.set(key, { at: Date.now(), files });
  const [oldest] = lookups.keys();
  if (lookups.size > MAX_LOOKUPS) lookups.delete(oldest);
}

async function loadItemFiles(db: PrismaClient, rootRealPath: string, itemId: number) {
  const row = await db.folderImportItem.findUnique({
    where: { id: itemId },
    include: { scan: { select: { platformId: true, unit: true, contentTypeId: true } } }
  });
  if (!row) throw new HttpError(404, '取り込みの候補が見つかりません');
  const { scan, ...item } = row;
  const find = (resolveKnownId: ResolveKnownId): Promise<ImportUnitFiles> =>
    createImportUnitFiles({ rootRealPath, resolveKnownId }).find(scan, item);
  // 採録と作品の全件が要るのは、記号を挟む ID のまとまりを組み直すときだけ。
  // 先に読まずに引き、走査のときと同じファイルがそろえばそれで決まる
  let found = await find(() => null);
  if (!found.unchanged) {
    found = await find(createKnownIdResolver(await loadImportTargets(db, scan.platformId)));
  }
  rememberLookup(`${rootRealPath}\0${itemId}`, found.files);
  return { item, found };
}

function sampleSource(files: readonly ImportFile[]): { archive: string } | { images: string[] } {
  if (files.length === 1 && isArchiveFile(files[0].relPath)) return { archive: files[0].relPath };
  return { images: files.map((f) => f.relPath).filter((relPath) => isImageFileName(relPath)) };
}

export async function getImportItemDetail(
  db: PrismaClient,
  rootRealPath: string,
  itemId: number
): Promise<FolderImportItemDetailDto> {
  const { item, found } = await loadItemFiles(db, rootRealPath, itemId);
  const source = sampleSource(found.files);
  const [[dto], available] = await Promise.all([
    toImportItemDtos(db, [item]),
    'images' in source
      ? source.images.length
      : resolveImportPath(rootRealPath, source.archive).then(countCbzImagePages)
  ]);
  return {
    item: dto,
    files: found.files.slice(0, MAX_LISTED_FILES).map((file) => ({
      name: path.posix.basename(file.relPath).normalize('NFC'),
      size: file.size
    })),
    unchanged: found.unchanged,
    sampleCount: Math.min(available ?? 0, MAX_SAMPLES)
  };
}

/** 先頭の数枚を縮めたもの（webp）。移行元は読むだけで、縮めた画像も保存しない */
export async function readImportItemSample(
  db: PrismaClient,
  rootRealPath: string,
  itemId: number,
  index: number
): Promise<Buffer> {
  const recent = lookups.get(`${rootRealPath}\0${itemId}`);
  const files =
    recent && Date.now() - recent.at < LOOKUP_TTL_MS
      ? recent.files
      : (await loadItemFiles(db, rootRealPath, itemId)).found.files;
  const source = sampleSource(files);
  const relPath = 'images' in source ? source.images[index] : source.archive;
  if (relPath === undefined || index >= MAX_SAMPLES) throw new HttpError(404, '画像がありません');
  const absolute = await resolveImportPath(rootRealPath, relPath);
  try {
    const buffer =
      'images' in source
        ? await fs.promises.readFile(absolute)
        : (await readCbzPage(absolute, index)).buffer;
    return await openSharp(buffer, { failOn: 'none' })
      .rotate()
      .resize(SAMPLE_LONG_EDGE, SAMPLE_LONG_EDGE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 70 })
      .toBuffer();
  } catch {
    // 壊れた画像や、縮められない形式。見本が出ないだけで、取り込みの可否とは別
    throw new HttpError(404, '画像を表示できません');
  }
}
