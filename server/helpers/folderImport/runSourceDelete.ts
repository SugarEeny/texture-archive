import type { StepCost } from '../backgroundTasks/etaEstimate';
import type { TaskContext } from '../backgroundTasks/taskTypes';
import type { Prisma, PrismaClient } from '../prismaClient';
import { formatBytes } from '../uploads/uploadLimits';
import { createDataDirGuard } from './dataDirGuard';
import type { SourceCompareMode } from './importDtoTypes';
import { DELETABLE_WHERE } from './deletableItems';
import { deleteItemSource } from './deleteItemSource';
import { StopImportError } from './importItem';
import { findWriteProblem, openImportRoot } from './importRoot';
import { createFinderByPlatform, type FolderImportRunDeps } from './runFolderImport';

/** 1 件の重さはファイルの大きさで桁が変わるので、実測が溜まるまでの仮の値 */
export const SOURCE_DELETE_STEP_COSTS: ReadonlyMap<string, StepCost> = new Map([
  ['delete', { priorMs: 2000, concurrency: 1 }]
]);

/** 権限や読み取りの失敗が続いたら、件ではなく移行元や保存先の異常とみて止める */
const SYSTEM_FAILURE_LIMIT = 5;

const TARGET_SELECT = {
  id: true,
  sourcePath: true,
  totalBytes: true,
  parsedTitle: true,
  sourceKeptReason: true,
  scan: { select: { platformId: true } },
  content: { select: { title: true, label: true } },
  members: { where: { role: 'page', state: 'done' }, select: { totalBytes: true } }
} satisfies Prisma.FolderImportItemSelect;
type Target = Prisma.FolderImportItemGetPayload<{ select: typeof TARGET_SELECT }>;

/**
 * 確かめる件を、同じフォルダが続く順に並べる（ファイルの引き直しがフォルダを 1 回だけ読むため）。
 * 前に消さなかった件は後に回す。途中で止めた続きなら、まだ確かめていない件から始まる。
 */
async function listTargetIds(db: PrismaClient, scanIds: number[]): Promise<number[]> {
  const rows = await db.folderImportItem.findMany({
    where: { AND: [DELETABLE_WHERE, { scanId: { in: scanIds } }] },
    orderBy: [{ sourcePath: 'asc' }, { unitKey: 'asc' }, { id: 'asc' }],
    select: { id: true, sourceKeptReason: true }
  });
  const isKept = (row: (typeof rows)[number]) => row.sourceKeptReason !== null;
  return [...rows.filter((row) => !isKept(row)), ...rows.filter(isKept)].map((row) => row.id);
}

/**
 * 取り込んだ作品の行を、ディスクに書き込み終える。ふだんの書き込みは停電までは守らないので、
 * 先に元ファイルを消すと、作品の行だけが巻き戻って、ファイルの持ち主が分からなくなりうる。
 */
async function flushDatabase(db: PrismaClient): Promise<void> {
  const [row] = await db.$queryRawUnsafe<{ busy: number | bigint }[]>(
    'PRAGMA wal_checkpoint(FULL)'
  );
  if (Number(row?.busy ?? 0) !== 0) {
    throw new StopImportError(
      'データベースを書き込み終えられませんでした。少し待ってからやり直してください'
    );
  }
}

/** 読んだ量から、いま何をしているかを出す（1 作品に何分もかかることがあるため） */
function createReadReporter(ctx: TaskContext, title: string, target: Target) {
  // 元と保存先の両方を読む
  const pages = target.members.reduce((sum, page) => sum + Number(page.totalBytes), 0);
  const total = (Number(target.totalBytes) + pages) * 2;
  let read = 0;
  let shown = -1;
  // 大きさだけで比べるときは 1 度も読まないので、先に題名を出しておく
  ctx.setDetail(`保存先と比べています: ${title}`);
  return (bytes: number) => {
    read += bytes;
    const percent = Math.min(99, Math.floor((read / Math.max(total, 1)) * 100));
    if (percent === shown) return;
    shown = percent;
    ctx.setDetail(`保存先と比べています: ${title}（${percent}%）`);
  };
}

function titleOf({ content, parsedTitle, sourcePath }: Target): string {
  if (content === null) return parsedTitle ?? sourcePath;
  return content.label === null ? content.title : `${content.title}（${content.label}）`;
}

/** 移行元の側の異常なら、件のせいにせずに全体を止める */
async function assertRootStillUsable(deps: FolderImportRunDeps, itemId: number): Promise<void> {
  const root = await openImportRoot(deps.importDir, deps.dataDir);
  const isReadOnly = root.available && (await findWriteProblem(root.realPath)) === 'read-only';
  if (root.available && !isReadOnly) return;
  await deps.db.folderImportItem.update({
    where: { id: itemId },
    data: { sourceKeptReason: null }
  });
  throw new StopImportError(
    isReadOnly ? '移行元が読み取り専用になりました' : '移行元のフォルダがつながらなくなりました'
  );
}

export interface SourceDeleteRequest {
  scanIds: number[];
  compare: SourceCompareMode;
}

/**
 * 選んだフォルダの、取り込み済みの元ファイルをまとめて消す。消してよいかは 1 件ずつ確かめる
 * （`deleteItemSource`）。消さなかった件には理由を残して次へ進む。中止しても、済んだ分はそのまま。
 */
export async function runSourceDelete(
  ctx: TaskContext,
  deps: FolderImportRunDeps,
  { scanIds, compare }: SourceDeleteRequest
): Promise<string> {
  const { db, dataDir, rootRealPath } = deps;
  await flushDatabase(db);
  const guard = await createDataDirGuard(db, dataDir);
  const finderOf = createFinderByPlatform(deps);
  const ids = await listTargetIds(db, scanIds);
  ctx.setSteps([{ key: 'delete', label: '元ファイルの削除', done: 0, total: ids.length }]);
  const tally = { deleted: 0, kept: 0, bytes: 0 };
  let systemFailures = 0;

  for (const id of ids) {
    if (ctx.isCanceled()) break;
    const startedAt = Date.now();
    const target = await db.folderImportItem.findUnique({ where: { id }, select: TARGET_SELECT });
    if (target === null) continue;
    const title = titleOf(target);
    const result = await deleteItemSource(
      {
        db,
        dataDir,
        rootRealPath,
        guard,
        compare,
        unitFiles: await finderOf(target.scan.platformId),
        isCanceled: ctx.isCanceled,
        onRead: createReadReporter(ctx, title, target)
      },
      id
    );
    if (result.status === 'canceled') break;
    if (result.status === 'deleted') {
      tally.deleted += 1;
      tally.bytes += result.bytes;
      systemFailures = 0;
      ctx.countUp('deleted', `消去済み（${formatBytes(tally.bytes)}）`);
      ctx.recordRecent(title, `消しました ・ ${formatBytes(result.bytes)}`);
    } else if (result.status === 'kept') {
      if (result.isSystemError) await assertRootStillUsable(deps, id);
      tally.kept += 1;
      systemFailures = result.isSystemError ? systemFailures + 1 : 0;
      ctx.countUp('kept', '消さなかった');
      ctx.recordRecent(title, result.reason);
      ctx.recordFailure(target.sourcePath, result.reason);
      if (systemFailures >= SYSTEM_FAILURE_LIMIT) {
        throw new StopImportError(`続けて失敗したため止めました: ${result.reason}`);
      }
    }
    ctx.advance('delete', Date.now() - startedAt);
  }
  const kept = tally.kept > 0 ? ` / 消さなかった ${tally.kept.toLocaleString()} 件` : '';
  return `${tally.deleted.toLocaleString()} 件の元ファイルを消しました（${formatBytes(tally.bytes)}）${kept}`;
}
