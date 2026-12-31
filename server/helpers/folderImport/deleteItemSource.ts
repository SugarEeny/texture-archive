import * as fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { HttpError } from '../HttpError';
import { logger } from '../logger';
import type { Prisma, PrismaClient } from '../prismaClient';
import type { DataDirGuard } from './dataDirGuard';
import { DELETABLE_WHERE } from './deletableItems';
import type { HashOptions } from './fileHash';
import { isSameFile, stampFile, type FileStamp } from './fileStamp';
import type { ImportFile } from './groupImportUnits';
import type { SourceCompareMode } from './importDtoTypes';
import { resolveImportPath } from './importRoot';
import type { ImportUnitFinder } from './importUnitFiles';
import { KEEP_REASONS, KeepSourceError, keepReasonOf } from './keepSource';
import { matchSavedFiles, matchSavedSizes } from './matchSavedFiles';
import { assertStillSaved, loadSavedWork, syncToDisk, type SavedWork } from './savedWork';
import { findWorkFiles } from './workFiles';

const LOG_MOD = 'folderImport';

export interface DeleteSourceDeps extends HashOptions {
  db: PrismaClient;
  dataDir: string;
  rootRealPath: string;
  unitFiles: ImportUnitFinder;
  guard: DataDirGuard;
  compare: SourceCompareMode;
  /** 保存先の書き込みを待つ処理。差し替えはテスト用 */
  syncToDisk?: (files: readonly FileStamp[]) => Promise<void>;
}

export type DeleteSourceResult =
  | { status: 'deleted'; files: number; bytes: number }
  | { status: 'kept'; reason: string; isSystemError: boolean }
  | { status: 'canceled' }
  | { status: 'skipped' };

const ITEM_INCLUDE = {
  scan: true,
  members: {
    where: { role: 'page', state: 'done' },
    orderBy: [{ sourcePath: 'asc' }, { unitKey: 'asc' }]
  },
  lead: {
    select: {
      contentId: true,
      members: {
        where: { role: 'variant', state: 'done', contentId: { not: null } },
        select: { contentId: true }
      }
    }
  }
} satisfies Prisma.FolderImportItemInclude;
type ItemRow = Prisma.FolderImportItemGetPayload<{ include: typeof ITEM_INCLUDE }>;

const planSchema = z.array(
  z.object({ relPath: z.string(), size: z.number(), mtimeMs: z.number() })
);

/** 消すファイル。前に消し始めていれば、そのときの一覧だけを見る（後から増えたものには触らない） */
async function listSourceFiles(deps: DeleteSourceDeps, item: ItemRow): Promise<ImportFile[]> {
  if (item.sourceDeletePlan !== null) return planSchema.parse(JSON.parse(item.sourceDeletePlan));
  const files = await findWorkFiles(deps.unitFiles, item.scan, [item, ...item.members]);
  if (files === null) throw new KeepSourceError(KEEP_REASONS.sourceChanged);
  return files;
}

/** 元ファイルが一覧のとおりにあるかを確かめる。消し始めた後の続きなら、無いものは飛ばす */
async function stampSources(
  { rootRealPath, guard }: DeleteSourceDeps,
  files: readonly ImportFile[],
  isResume: boolean
): Promise<FileStamp[]> {
  const stamps: FileStamp[] = [];
  const checkedDirs = new Set<string>();
  for (const { relPath, size, mtimeMs } of files) {
    const absolute = path.join(rootRealPath, relPath);
    const stamp = await stampFile(absolute);
    if (stamp === null && isResume) continue;
    const isListed = stamp !== null && stamp.size === size && stamp.mtimeMs === mtimeMs;
    // 途中のフォルダがリンクに差し替えられていれば、別の場所のファイルを消すことになる
    if (!isListed || (await resolveImportPath(rootRealPath, relPath)) !== absolute) {
      throw new KeepSourceError(KEEP_REASONS.sourceChanged);
    }
    const dir = path.dirname(absolute);
    if (!checkedDirs.has(dir) && (await guard.isInsideData(dir, rootRealPath))) {
      throw new KeepSourceError(KEEP_REASONS.insideData);
    }
    checkedDirs.add(dir);
    stamps.push(stamp);
  }
  return stamps;
}

/** 比べる相手の作品。同じ中身として取り込まなかった件は、本体とそのバリアントのどれか */
function savedContentIds({ role, contentId, lead }: ItemRow): number[] {
  if (role !== 'same') return [contentId!];
  return [lead!.contentId!, ...lead!.members.map((member) => member.contentId!)];
}

/**
 * 中身まで読んで比べるか。「同じ中身」の件は保存先へコピーしておらず、スキャンのときは先頭と末尾しか
 * 比べていないことがあるので、`size` でも読む。
 */
const readsContents = (compare: SourceCompareMode, { role }: ItemRow) =>
  compare === 'full' || (compare === 'size' && role === 'same');

/** 元ファイルが全部入っている作品を探す。無ければ KeepSourceError、中止したら null */
async function findSavedWork(
  deps: DeleteSourceDeps,
  item: ItemRow,
  sources: readonly FileStamp[]
): Promise<SavedWork | null> {
  const identities = new Set(sources.map((source) => source.identity));
  let problem: unknown = null;
  for (const contentId of savedContentIds(item)) {
    try {
      const work = await loadSavedWork(deps.db, deps.dataDir, contentId);
      if (work.files.some((file) => identities.has(file.identity))) {
        throw new KeepSourceError(KEEP_REASONS.insideData);
      }
      const result = readsContents(deps.compare, item)
        ? await matchSavedFiles(sources, work.files, deps)
        : await matchSavedSizes(sources, work.files);
      if (result === 'canceled') return null;
      if (result === 'match') return work;
      problem ??= new KeepSourceError(KEEP_REASONS.mismatch);
    } catch (err) {
      problem ??= err;
    }
  }
  throw problem;
}

/** 1 つずつ消す。直前に、確かめたときのままのファイルかを見直す */
async function deleteFiles(sources: readonly FileStamp[]): Promise<void> {
  for (const source of sources) {
    if (!(await isSameFile(source))) throw new KeepSourceError(KEEP_REASONS.sourceChanged);
    await fs.promises.unlink(source.absolute);
  }
}

/** 空になったフォルダを、上へたどって消す。中に何か残っているフォルダは rmdir が断る */
async function removeEmptyDirs(
  rootRealPath: string,
  scanRoot: string,
  files: readonly ImportFile[]
): Promise<void> {
  const prefix = scanRoot === '' ? '' : `${scanRoot}/`;
  for (const start of new Set(files.map(({ relPath }) => path.posix.dirname(relPath)))) {
    for (let dir = start; dir !== '.' && dir.startsWith(prefix); dir = path.posix.dirname(dir)) {
      try {
        await fs.promises.rmdir(path.join(rootRealPath, dir));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') break;
      }
    }
  }
}

/**
 * スキャンしたフォルダがあるか。移行元が外れていると、ファイルが「もう消えた」ように見えるため先に見る。
 * スキャンしたフォルダだけが無いなら、ほかのフォルダの件は続けられる
 */
async function assertScanRootExists(rootRealPath: string, scanRoot: string): Promise<void> {
  try {
    await resolveImportPath(rootRealPath, scanRoot);
  } catch (err) {
    const isMissing = err instanceof HttpError && err.status === 404;
    if (isMissing && fs.existsSync(rootRealPath)) {
      throw new KeepSourceError(KEEP_REASONS.sourceChanged);
    }
    throw err;
  }
}

/** 確かめてから消す。消したファイルを返す。中止したら null */
async function verifyAndDelete(deps: DeleteSourceDeps, item: ItemRow): Promise<FileStamp[] | null> {
  const { db, dataDir, rootRealPath } = deps;
  await assertScanRootExists(rootRealPath, item.scan.rootPath);
  const files = await listSourceFiles(deps, item);
  const sources = await stampSources(deps, files, item.sourceDeletePlan !== null);
  if (sources.length > 0) {
    const work = await findSavedWork(deps, item, sources);
    if (work === null) return null;
    await (deps.syncToDisk ?? syncToDisk)(work.files);
    await assertStillSaved(db, dataDir, work);
    for (const source of sources) {
      if (!(await isSameFile(source))) throw new KeepSourceError(KEEP_REASONS.sourceChanged);
    }
    if (item.sourceDeletePlan === null) {
      await db.folderImportItem.update({
        where: { id: item.id },
        data: { sourceDeletePlan: JSON.stringify(files) }
      });
    }
    await deleteFiles(sources);
  }
  await removeEmptyDirs(rootRealPath, item.scan.rootPath, files);
  return sources;
}

/**
 * 取り込み済みの 1 件の、元のファイルを消す。
 *
 * 元のファイルが**全部**保存先にあると確かめてからでないと、1 つも消さない（中身まで読むか、大きさだけ
 * 比べるかは `compare`）。確かめるのは今の保存先なので、
 * 取り込んだ後に編集した作品の元ファイルは残る。消し始める前に一覧を書いておき、途中で落ちても、
 * 残ったファイルだけを同じように確かめて続ける。フォルダは空のときだけ消す（中身ごとは消さない）。
 */
export async function deleteItemSource(
  deps: DeleteSourceDeps,
  itemId: number
): Promise<DeleteSourceResult> {
  const { db } = deps;
  const item = await db.folderImportItem.findFirst({
    where: { AND: [{ id: itemId }, DELETABLE_WHERE] },
    include: ITEM_INCLUDE
  });
  if (item === null) return { status: 'skipped' };
  try {
    const deleted = await verifyAndDelete(deps, item);
    if (deleted === null) return { status: 'canceled' };
    await db.folderImportItem.updateMany({
      where: { id: { in: [item.id, ...item.members.map((member) => member.id)] } },
      data: { sourceDeletedAt: new Date(), sourceDeletePlan: null, sourceKeptReason: null }
    });
    const bytes = deleted.reduce((sum, file) => sum + file.size, 0);
    logger.info(LOG_MOD, 'Deleted source files', {
      itemId,
      files: deleted.length,
      bytes,
      compare: deps.compare
    });
    return { status: 'deleted', files: deleted.length, bytes };
  } catch (err) {
    const { reason, isSystemError } = keepReasonOf(err);
    if (isSystemError) logger.warn(LOG_MOD, 'Failed to delete source files', { itemId, err });
    await db.folderImportItem.update({
      where: { id: itemId },
      data: { sourceKeptReason: reason }
    });
    return { status: 'kept', reason, isSystemError };
  }
}
