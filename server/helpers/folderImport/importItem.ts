import * as fs from 'fs';
import path from 'path';
import { prepareFinalize, runFinalize } from '../../routes/contents/finalize/runFinalize';
import { assertExternalIdNotTaken, createContentRow } from '../contents/createContent';
import { setThumbnailFromPage } from '../contents/setThumbnailFromPage';
import { validateSlotFiles } from '../finalizeValidation';
import { HttpError } from '../HttpError';
import { ALL_FIELDS } from '../inbox/applyDtoTypes';
import { buildApplyPlan } from '../inbox/applyPlan';
import { applyRow } from '../inbox/applyRow';
import { logger } from '../logger';
import type { Prisma, PrismaClient } from '../prismaClient';
import { toAbsoluteContentPath } from '../storage';
import { invalidateTitleIndexCache } from '../titleCarryover/titleIndexCache';
import { diskFreeBytes, formatBytesGB } from '../uploads/uploadLimits';
import { getUploadPhase } from '../uploadTasks/busyContents';
import { isViewableContentType } from '../viewerPaging';
import type { ImportFile } from './groupImportUnits';
import { assertAttachableContent, findContentOfCollected } from './importDecisions';
import type { FolderImportRoute } from './importDtoTypes';
import { holdsImportedFiles, isFinalized, resetPartialImport } from './importedFiles';
import { findWorkFiles } from './workFiles';
import type { ImportUnitFinder } from './importUnitFiles';
import { createStageReporter, emitTo, type ReportStage } from './importStageLabel';
import { createVariant, findVariantParent, type VariantParent } from './importVariant';
import {
  valuesFromCollected,
  valuesWithoutCollected,
  type NewContentValues
} from './newContentValues';
import { reflectNewOwner } from './reflectNewOwner';
import { attachDetailsAndRememberOwner } from './siteOwner';
import {
  IMPORT_FILES_CHANGED_MESSAGE,
  stagedFileNames,
  stageImportFiles
} from './stageImportFiles';

const LOG_MOD = 'folderImport';

/** この 1 件ではなく、取り込み全体を止める理由（空き容量など） */
export class StopImportError extends Error {}

export interface ImportItemDeps {
  db: PrismaClient;
  dataDir: string;
  rootRealPath: string;
  unitFiles: ImportUnitFinder;
  selfUserId: string;
  /** 常に残しておく空き容量 */
  diskReserveBytes: number;
  /** いま何をしているか（作品名と段階）。1 作品に何分もかかることがあるため */
  onProgress?: (detail: string) => void;
}

export type ImportItemResult =
  | { status: 'done'; title: string }
  | {
      status: 'failed';
      title: string;
      message: string;
      /** 件の側の理由（ファイルが変わったなど）ではない、思いがけない失敗 */
      isSystemError: boolean;
    }
  | { status: 'skipped' };

const ITEM_INCLUDE = {
  scan: true,
  // 別の場所にある続きのページ。本体と一緒に取り込む
  members: { where: { role: 'page' }, orderBy: [{ sourcePath: 'asc' }, { unitKey: 'asc' }] }
} satisfies Prisma.FolderImportItemInclude;
type ItemRow = Prisma.FolderImportItemGetPayload<{ include: typeof ITEM_INCLUDE }>;

/** ファイルを入れる先。作品はまだ作らない */
type Destination =
  | { kind: 'resume'; contentId: number }
  | { kind: 'existing'; contentId: number }
  | { kind: 'create'; values: NewContentValues }
  | { kind: 'variant'; parent: VariantParent };

const stagingDirOf = (dataDir: string, name: string) => path.join(dataDir, '.staging', name);

async function assertNotUploading(db: PrismaClient, contentId: number): Promise<void> {
  if ((await getUploadPhase(db, contentId)) !== null) {
    throw new HttpError(409, 'この作品へは、いまアップロードしています');
  }
}

const settingsOf = ({ scan }: ItemRow) => ({ ...scan, route: scan.route as FolderImportRoute });

async function resolveDestination(db: PrismaClient, item: ItemRow): Promise<Destination> {
  const { scan } = item;
  const settings = settingsOf(item);
  if (item.contentId !== null) {
    const content = await db.content.findUniqueOrThrow({ where: { id: item.contentId } });
    if (content.deletedAt !== null) throw new HttpError(409, 'ゴミ箱に入っている作品です');
    await assertNotUploading(db, content.id);
    return { kind: 'resume', contentId: content.id };
  }
  if (item.leadId !== null) {
    const parent = await findVariantParent(db, item.leadId);
    await assertNotUploading(db, parent.id);
    return { kind: 'variant', parent };
  }
  if (item.decision === 'new') {
    const name = item.unitKey || path.posix.basename(item.sourcePath);
    return { kind: 'create', values: valuesWithoutCollected({ ...item, name }, settings) };
  }
  // 選んだ後で作品が作られていれば、2 つ目を作らずにそこへ付ける
  const { targetCollectedId } = item;
  const linked =
    targetCollectedId === null ? null : await findContentOfCollected(db, targetCollectedId);
  const contentId = linked?.id ?? item.targetContentId;
  if (contentId !== null) {
    await assertAttachableContent(db, contentId, scan.contentTypeId);
    await assertNotUploading(db, contentId);
    return { kind: 'existing', contentId };
  }
  if (targetCollectedId === null) throw new HttpError(409, '取り込む相手が決まっていません');
  return { kind: 'create', values: await valuesFromCollected(db, targetCollectedId, settings) };
}

/** 進み具合に出す作品名 */
async function titleOf(db: PrismaClient, destination: Destination): Promise<string> {
  if (destination.kind === 'create') return destination.values.data.title;
  if (destination.kind === 'variant') return destination.parent.title;
  const { title } = await db.content.findUniqueOrThrow({ where: { id: destination.contentId } });
  return title;
}

async function assertEnoughSpace(deps: ImportItemDeps, bytes: number): Promise<void> {
  const free = await diskFreeBytes(deps.dataDir);
  if (free !== null && free - deps.diskReserveBytes < bytes) {
    throw new StopImportError(`ディスクの空きが足りません（空き ${formatBytesGB(free)}）`);
  }
}

/**
 * 作品を決めて、件に書き込む（以後に落ちても、続きはこの作品で行う）。
 * `targetContentId` は「元からあった作品に付けた」ときだけ残す。続きのときの見分けに使う。
 */
async function claimContent(
  { db, dataDir }: ImportItemDeps,
  item: ItemRow,
  destination: Destination
): Promise<number> {
  if (destination.kind === 'resume') return destination.contentId;
  if (destination.kind === 'existing') {
    const { contentId } = destination;
    await db.folderImportItem.update({
      where: { id: item.id },
      data: { contentId, targetContentId: contentId }
    });
    return contentId;
  }
  if (destination.kind === 'variant') {
    const { parent } = destination;
    const { contentTypeId } = item.scan;
    return db.$transaction((tx) => createVariant(tx, parent, item, contentTypeId));
  }
  const { data, details, provisional, siteOwner } = destination.values;
  // 失敗しうる検査はトランザクションの前に済ませる（巻き戻しは、ほかの要求の書き込みまで消す）
  await assertExternalIdNotTaken(db, data.platformId ?? null, data.externalId ?? null);
  const { contentId, owner } = await db.$transaction(async (tx) => {
    const content = await createContentRow(tx, { ...data, score: null });
    const owner = await attachDetailsAndRememberOwner(tx, content.id, details, siteOwner);
    await tx.folderImportItem.update({
      where: { id: item.id },
      data: {
        contentId: content.id,
        targetContentId: null,
        provisional: provisional === null ? null : JSON.stringify(provisional)
      }
    });
    return { contentId: content.id, owner };
  });
  invalidateTitleIndexCache();
  const { targetCollectedId: collectedId } = item;
  if (owner !== null && collectedId !== null) {
    await reflectNewOwner(db, dataDir, owner, { id: contentId, collectedId }, settingsOf(item));
  }
  return contentId;
}

/** 発売日・タグ・価格・表紙などを、採録の一括反映と同じ処理で埋める（空の欄だけ） */
async function applyCollected(deps: ImportItemDeps, collectedId: number): Promise<void> {
  const [planned] = await buildApplyPlan(deps.db, {
    ids: [collectedId],
    // 作品形式は走査の設定が正。採録の区分では変えない
    options: { fields: { ...ALL_FIELDS, contentType: false }, overwrite: false }
  });
  if (planned) await applyRow(deps.db, deps.dataDir, planned.write);
}

async function finalizeStaged(
  deps: ImportItemDeps,
  contentId: number,
  stagingDir: string,
  contentTypeId: string,
  report: ReportStage
): Promise<void> {
  const { db, dataDir, selfUserId } = deps;
  const target = stagingDirOf(dataDir, String(contentId));
  await fs.promises.rm(target, { recursive: true, force: true });
  await fs.promises.mkdir(target, { recursive: true });
  await fs.promises.rename(stagingDir, path.join(target, 'slot_0'));
  const slots = [{ contentTypeId }];
  const prepared = await prepareFinalize(db, dataDir, contentId, slots);
  await runFinalize(prepared, {
    db,
    dataDir,
    slots,
    contentTypeId,
    selfUserId,
    emit: emitTo(report),
    deferDiffGroups: true
  });
}

/** 採録に表紙が無かったときの補い。作れなくても取り込みは成功のままにする */
async function fillThumbnail(deps: ImportItemDeps, contentId: number): Promise<void> {
  const content = await deps.db.content.findUniqueOrThrow({
    where: { id: contentId },
    select: { thumbnailPath: true, contentTypeId: true }
  });
  if (content.thumbnailPath !== null || !isViewableContentType(content.contentTypeId)) return;
  await setThumbnailFromPage(deps.db, deps.dataDir, contentId, 1).catch((err: unknown) => {
    logger.warn(LOG_MOD, 'Failed to create a thumbnail from the first page', { contentId, err });
  });
}

/** 続きのとき、作品に今あるファイルがこの取り込みのものかを確かめる */
async function assertOwnFiles(
  deps: ImportItemDeps,
  contentId: number,
  files: readonly ImportFile[],
  names: readonly string[]
): Promise<void> {
  const { path: relPath } = await deps.db.content.findUniqueOrThrow({ where: { id: contentId } });
  if (relPath === null) return;
  const dir = toAbsoluteContentPath(deps.dataDir, relPath);
  if (!(await holdsImportedFiles(dir, files, names))) {
    throw new HttpError(409, 'この作品には、すでに別のファイルがあります');
  }
}

async function runItem(deps: ImportItemDeps, item: ItemRow, stagingDir: string): Promise<string> {
  const { db, dataDir, rootRealPath } = deps;
  const { scan } = item;
  const files = await findWorkFiles(deps.unitFiles, scan, [item, ...item.members]);
  if (files === null) throw new HttpError(409, IMPORT_FILES_CHANGED_MESSAGE);
  const names = stagedFileNames(files.map((file) => file.relPath));

  const destination = await resolveDestination(db, item);
  const report = createStageReporter(await titleOf(db, destination), deps.onProgress);
  const isResume = destination.kind === 'resume';
  if (isResume) await assertOwnFiles(deps, destination.contentId, files, names);
  const isFilesReady = isResume && (await isFinalized(db, destination.contentId));

  if (!isFilesReady) {
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    await assertEnoughSpace(deps, totalBytes);
    report('copying', 0, files.length);
    await stageImportFiles({
      rootRealPath,
      files,
      destDir: stagingDir,
      onCopied: (done) => report('copying', done, files.length)
    });
    report('checking');
    // 壊れた書庫などは、作品を作る前に見つける
    const invalid = await validateSlotFiles(stagingDir, names, scan.contentTypeId);
    if (invalid !== null) throw new HttpError(400, invalid);
  }

  const contentId = await claimContent(deps, item, destination);
  const isExistingWork =
    destination.kind === 'existing' || (isResume && item.targetContentId !== null);
  if (item.decision === 'target' && item.targetCollectedId !== null && !isExistingWork) {
    await applyCollected(deps, item.targetCollectedId);
  }
  if (!isFilesReady) {
    if (isResume) await resetPartialImport(db, dataDir, contentId, names);
    await finalizeStaged(deps, contentId, stagingDir, scan.contentTypeId, report);
  }
  await fillThumbnail(deps, contentId);
  const { title, label } = await db.content.findUniqueOrThrow({ where: { id: contentId } });
  return item.leadId !== null && label !== null ? `${title}（${label}）` : title;
}

/** 続きのページの件も、本体と同時に取り込み済みにする */
async function finishItem(db: PrismaClient, { id, runId, members }: ItemRow): Promise<void> {
  const finishedAt = new Date();
  await db.$transaction(async (tx) => {
    const { contentId } = await tx.folderImportItem.update({
      where: { id },
      data: { state: 'done', finishedAt }
    });
    await tx.folderImportItem.updateMany({
      where: { id: { in: members.map((member) => member.id) } },
      data: { state: 'done', finishedAt, runId, contentId }
    });
  });
}

/**
 * 取り込み待ちの 1 件を作品にする。**何度やり直しても、作品は 1 つしかできない。**
 *
 * コピーと検査を先に済ませてから作品を作る。作品を作るのと、件に作品の番号を書くのは
 * 同じトランザクションなので、どこで落ちても続きから行える。移行元は読むだけ。
 */
export async function importItem(deps: ImportItemDeps, itemId: number): Promise<ImportItemResult> {
  const { db, dataDir } = deps;
  const claimed = await db.folderImportItem.updateMany({
    where: { id: itemId, state: 'queued' },
    data: { state: 'running', errorMessage: null }
  });
  if (claimed.count === 0) return { status: 'skipped' };
  const item = await db.folderImportItem.findUniqueOrThrow({
    where: { id: itemId },
    include: ITEM_INCLUDE
  });
  const stagingDir = stagingDirOf(dataDir, `folder-import-${itemId}`);
  try {
    const title = await runItem(deps, item, stagingDir);
    await finishItem(db, item);
    return { status: 'done', title };
  } catch (err) {
    if (err instanceof StopImportError) {
      await db.folderImportItem.update({ where: { id: itemId }, data: { state: 'queued' } });
      throw err;
    }
    const message = err instanceof Error ? err.message : String(err);
    logger.warn(LOG_MOD, 'Failed to import an item', { itemId, err });
    await db.folderImportItem.update({
      where: { id: itemId },
      data: { state: 'failed', errorMessage: message, finishedAt: new Date() }
    });
    const title = item.parsedTitle ?? item.sourcePath;
    return { status: 'failed', title, message, isSystemError: !(err instanceof HttpError) };
  } finally {
    await fs.promises.rm(stagingDir, { recursive: true, force: true });
  }
}
