import { createImportBackup, pruneBackupDir } from '../backup/importBackup';
import { readAppSettings } from '../appSettings/store';
import type { StepCost } from '../backgroundTasks/etaEstimate';
import type { TaskContext } from '../backgroundTasks/taskTypes';
import { HttpError } from '../HttpError';
import type { Prisma, PrismaClient } from '../prismaClient';
import { serverEvents } from '../serverEvents/serverEventHub';
import { importItem, StopImportError, type ImportItemDeps } from './importItem';
import { LEFTOVER_VARIANT_WHERE, SELECTED_WHERE } from './importItemQueries';
import { openImportRoot } from './importRoot';
import { createImportUnitFiles, type ImportUnitFinder } from './importUnitFiles';
import { loadImportTargets } from './loadImportTargets';
import { createKnownIdResolver } from './matchImportUnits';

/** 1 件の重さはファイルの大きさで桁が変わるので、実測が溜まるまでの仮の値 */
export const FOLDER_IMPORT_STEP_COSTS: ReadonlyMap<string, StepCost> = new Map([
  ['import', { priorMs: 2000, concurrency: 1 }]
]);

const BATCH_SIZE = 100;
/** 件の側の理由（ファイルが変わったなど）でない失敗が続いたら、保存先などの異常とみて止める */
const SYSTEM_FAILURE_LIMIT = 5;

export interface FolderImportRunDeps {
  db: PrismaClient;
  dataDir: string;
  importDir: string;
  rootRealPath: string;
}

export type FolderImportRunRequest =
  { kind: 'new'; startedByUserId: string } | { kind: 'resume' | 'retry'; runId: number };

/** 最後に始めた取り込み。続きが残っているのは、常にこの 1 回だけ */
export function findLatestRun(db: PrismaClient) {
  return db.folderImportRun.findFirst({ orderBy: { id: 'desc' } });
}

/** 作品とバリアントの数。続きのページは本体と一緒に 1 作品になるので数えない */
export function countRunItems(db: PrismaClient, runId: number, states: string[]): Promise<number> {
  return db.folderImportItem.count({
    where: {
      runId,
      state: { in: states },
      OR: [{ role: null }, { role: { not: 'page' } }]
    }
  });
}

function queueVariants(
  tx: Prisma.TransactionClient,
  runId: number,
  scopes: Prisma.FolderImportItemWhereInput[]
) {
  return tx.folderImportItem.updateMany({
    where: { role: 'variant', state: { in: ['idle', 'failed'] }, OR: scopes },
    data: { state: 'queued', runId, errorMessage: null }
  });
}

/** 取り込む件を「待ち」にする。トランザクションなので、件だけ・回だけが残ることはない */
function openRun(
  db: PrismaClient,
  request: FolderImportRunRequest,
  backupName: string
): Promise<{ id: number; startedByUserId: string | null }> {
  return db.$transaction(async (tx) => {
    if (request.kind === 'new') {
      const { startedByUserId } = request;
      const run = await tx.folderImportRun.create({
        data: { status: 'running', backupName, startedByUserId }
      });
      await tx.folderImportItem.updateMany({
        where: SELECTED_WHERE,
        data: { state: 'queued', runId: run.id, errorMessage: null }
      });
      // 続きのページは本体と一緒に取り込むので、待ちに入れるのはバリアントだけ
      await queueVariants(tx, run.id, [{ lead: { runId: run.id } }, LEFTOVER_VARIANT_WHERE]);
      return run;
    }
    if (request.kind === 'retry') {
      await tx.folderImportItem.updateMany({
        // 失敗した後で対象から外した件や、ほかの作品にまとめた件は入れない
        where: {
          runId: request.runId,
          state: 'failed',
          leadId: null,
          decision: { in: ['target', 'new'] }
        },
        data: { state: 'queued', errorMessage: null }
      });
      await queueVariants(tx, request.runId, [
        { lead: { runId: request.runId, state: { in: ['queued', 'done'] } } }
      ]);
    }
    return tx.folderImportRun.update({
      where: { id: request.runId },
      data: { status: 'running', backupName, errorMessage: null, finishedAt: null }
    });
  });
}

/** 走査の設定のプラットフォームごとに、ファイルの引き直しを使い回す */
export function createFinderByPlatform({
  db,
  rootRealPath
}: Pick<FolderImportRunDeps, 'db' | 'rootRealPath'>) {
  const finders = new Map<number | null, ImportUnitFinder>();
  return async (platformId: number | null): Promise<ImportUnitFinder> => {
    const cached = finders.get(platformId);
    if (cached) return cached;
    const resolveKnownId = createKnownIdResolver(await loadImportTargets(db, platformId));
    const finder = createImportUnitFiles({ rootRealPath, resolveKnownId });
    finders.set(platformId, finder);
    return finder;
  };
}

/** 移行元が外れたせいで失敗したのなら、件を待ちに戻して全体を止める */
async function assertRootStillOpen(deps: FolderImportRunDeps, itemId: number): Promise<void> {
  const root = await openImportRoot(deps.importDir, deps.dataDir);
  if (root.available) return;
  await deps.db.folderImportItem.update({
    where: { id: itemId },
    data: { state: 'queued', errorMessage: null }
  });
  throw new StopImportError('移行元のフォルダがつながらなくなりました');
}

const QUEUED_SELECT = {
  id: true,
  sourcePath: true,
  fileCount: true,
  scan: { select: { platformId: true } }
} satisfies Prisma.FolderImportItemSelect;
// 同じフォルダの件を続けて処理する（ファイルの引き直しがフォルダを 1 回だけ読むため）
const QUEUED_ORDER = [
  { sourcePath: 'asc' },
  { unitKey: 'asc' },
  { id: 'asc' }
] satisfies Prisma.FolderImportItemOrderByWithRelationInput[];

/**
 * 待ちの件を取り込む順に返す。**本体のすぐ後に、そのバリアント**を続ける
 * （途中でやめたときに、バリアントの欠けた作品を多く残さない）。
 * 前の回で本体だけ済んでいたバリアントは、最後に回す。
 */
async function* queuedItems(db: PrismaClient, runId: number) {
  const where = { runId, state: 'queued' } satisfies Prisma.FolderImportItemWhereInput;
  const query = { orderBy: QUEUED_ORDER, take: BATCH_SIZE, select: QUEUED_SELECT };
  for (const isLead of [true, false]) {
    for (;;) {
      const leadId = isLead ? null : { not: null };
      const batch = await db.folderImportItem.findMany({ where: { ...where, leadId }, ...query });
      if (batch.length === 0) break;
      for (const item of batch) {
        yield item;
        if (!isLead) continue;
        yield* await db.folderImportItem.findMany({
          where: { ...where, leadId: item.id },
          orderBy: QUEUED_ORDER,
          select: QUEUED_SELECT
        });
      }
    }
  }
}

async function importQueued(
  ctx: TaskContext,
  deps: FolderImportRunDeps,
  run: { id: number; startedByUserId: string | null }
): Promise<{ done: number; failed: number }> {
  const { db, dataDir, rootRealPath } = deps;
  const { uploads } = await readAppSettings(dataDir);
  const finderOf = createFinderByPlatform(deps);
  const tally = { done: 0, failed: 0 };
  let systemFailures = 0;

  for await (const { id, sourcePath, fileCount, scan } of queuedItems(db, run.id)) {
    if (ctx.isCanceled()) return tally;
    const startedAt = Date.now();
    const itemDeps: ImportItemDeps = {
      db,
      dataDir,
      rootRealPath,
      unitFiles: await finderOf(scan.platformId),
      selfUserId: run.startedByUserId ?? '',
      diskReserveBytes: uploads.diskReserveBytes,
      onProgress: ctx.setDetail
    };
    const result = await importItem(itemDeps, id);
    if (result.status === 'done') {
      tally.done += 1;
      systemFailures = 0;
      ctx.countUp('done', '取り込み');
      ctx.recordRecent(result.title, `${fileCount.toLocaleString()} ファイル`);
    } else if (result.status === 'failed') {
      await assertRootStillOpen(deps, id);
      tally.failed += 1;
      ctx.countUp('failed', '失敗');
      ctx.recordFailure(sourcePath, result.message);
      systemFailures = result.isSystemError ? systemFailures + 1 : 0;
      if (systemFailures >= SYSTEM_FAILURE_LIMIT) {
        throw new StopImportError(`続けて失敗したため止めました: ${result.message}`);
      }
    }
    ctx.advance('import', Date.now() - startedAt);
  }
  return tally;
}

/**
 * 対象にした件をまとめて取り込む。DB の控えを取れなければ始めない。
 *
 * 1 件の失敗では止まらず、件に理由を残して次へ進む。止まるのは、中止・空き不足・移行元が外れた・
 * 保存先の異常のときだけで、どれも残りは「待ち」のままなので続きから行える。
 */
export async function runFolderImport(
  ctx: TaskContext,
  deps: FolderImportRunDeps,
  request: FolderImportRunRequest
): Promise<string> {
  const { db, dataDir } = deps;
  ctx.setDetail('データベースの控えを作成しています');
  const backupName = await createImportBackup(db, dataDir);
  const run = await openRun(db, request, backupName);
  ctx.setDetail(null);
  const total = await countRunItems(db, run.id, ['queued']);
  ctx.setSteps([{ key: 'import', label: '取り込み', done: 0, total }]);

  const close = (status: string, errorMessage: string | null) =>
    db.folderImportRun.update({
      where: { id: run.id },
      data: { status, errorMessage, finishedAt: new Date() }
    });
  try {
    const { done, failed } = await importQueued(ctx, deps, run);
    await close(ctx.isCanceled() ? 'canceled' : 'finished', null);
    const failure = failed > 0 ? ` / 失敗 ${failed.toLocaleString()} 件` : '';
    return `${done.toLocaleString()} 件を取り込みました${failure}`;
  } catch (err) {
    await close('stopped', err instanceof Error ? err.message : String(err));
    throw err;
  } finally {
    await pruneBackupDir(dataDir);
    // 取り込み済みの採録の件数が変わっている
    serverEvents.publish('inbox');
  }
}

/** 残りの取り込みをやめる。件は「待ち」から元に戻り、選んだ内容はそのまま残る */
export async function discardRunRemainder(db: PrismaClient): Promise<number> {
  const run = await findLatestRun(db);
  if (!run) throw new HttpError(409, '途中の取り込みはありません');
  const { count } = await db.folderImportItem.updateMany({
    where: { runId: run.id, state: 'queued' },
    data: { state: 'idle', runId: null }
  });
  return count;
}
