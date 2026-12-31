import type { PrismaClient } from '../prismaClient';
import type { TaskContext } from '../backgroundTasks/taskTypes';
import { EDITABLE_STATES } from './arrangeMatches';
import { groupImportUnits, type ImportUnitKind } from './groupImportUnits';
import { restoreUnit } from './importItemRows';
import { loadImportTargets } from './loadImportTargets';
import { createImportMatcher, type ImportMatch } from './matchImportUnits';
import { findSameUnits } from './findSameUnits';
import type { SameContentsMode } from './sameContents';
import {
  ARRANGED_ROW_SELECT,
  saveRematchedUnits,
  saveScannedUnits,
  type OnSaved
} from './saveScanResults';
import { scanImportFiles } from './scanImportFiles';
import { yieldToOthers } from './yieldToOthers';

/** 照合は CPU だけの仕事なので、この件数ごとに譲らないとほかの要求が止まる */
const YIELD_EVERY = 100;

const CANCELED_MESSAGE = '中止しました';
const RESTARTED_MESSAGE = 'サーバーが再起動したため、途中で止まりました';

/** 保存の間の表示。前の段階の割合（100%）は残さない */
function startSaving(ctx: TaskContext): OnSaved {
  ctx.setSteps([]);
  return (done, total) =>
    ctx.setDetail(
      `結果を保存しています（${done.toLocaleString()} / ${total.toLocaleString()} 件）`
    );
}

async function matchAll(
  ctx: TaskContext,
  count: number,
  matchAt: (index: number) => ImportMatch
): Promise<ImportMatch[] | null> {
  ctx.setSteps([{ key: 'match', label: '照合', done: 0, total: count }]);
  const matches: ImportMatch[] = [];
  for (let i = 0; i < count; i += 1) {
    if (i % YIELD_EVERY === 0) {
      await yieldToOthers();
      if (ctx.isCanceled()) return null;
    }
    const startedAt = Date.now();
    matches.push(matchAt(i));
    ctx.advance('match', Date.now() - startedAt);
  }
  return matches;
}

/** このフォルダの内側・外側で、すでに走査したフォルダ */
async function findNestedScans(
  db: PrismaClient,
  scan: { id: number; rootPath: string }
): Promise<{ inner: string[]; outerIds: number[] }> {
  const others = await db.folderImportScan.findMany({
    where: { id: { not: scan.id } },
    select: { id: true, rootPath: true }
  });
  const isInside = (outer: string, inner: string) => outer === '' || inner.startsWith(`${outer}/`);
  return {
    inner: others.map((o) => o.rootPath).filter((root) => isInside(scan.rootPath, root)),
    outerIds: others.filter((o) => isInside(o.rootPath, scan.rootPath)).map((o) => o.id)
  };
}

/**
 * 外側のフォルダの走査から、この下の件を外す。入れ子のフォルダは細かい方の走査だけが持つ
 * （両方に残すと、同じファイルを 2 つの作品として取り込んでしまう）
 */
async function releaseFromOuterScans(
  db: PrismaClient,
  outerIds: number[],
  rootPath: string
): Promise<void> {
  if (outerIds.length === 0) return;
  await db.folderImportItem.deleteMany({
    where: {
      scanId: { in: outerIds },
      state: { in: EDITABLE_STATES },
      OR: [{ sourcePath: rootPath }, { sourcePath: { startsWith: `${rootPath}/` } }]
    }
  });
}

async function failScan(db: PrismaClient, scanId: number, errorMessage: string): Promise<void> {
  await db.folderImportScan.updateMany({
    where: { id: scanId },
    data: { status: 'failed', errorMessage }
  });
}

/** 終わらなかったときに、走査の行へ理由を残す。`run` が null を返したら中止 */
async function withScanStatus(
  db: PrismaClient,
  scanId: number,
  run: () => Promise<string | null>
): Promise<string> {
  try {
    const summary = await run();
    if (summary === null) await failScan(db, scanId, CANCELED_MESSAGE);
    return summary ?? CANCELED_MESSAGE;
  } catch (err) {
    await failScan(db, scanId, err instanceof Error ? err.message : String(err));
    throw err;
  }
}

/** フォルダを走査し、1 作品ずつの候補にまとめて照合する。移行元は読むだけ */
export function runImportScan(
  ctx: TaskContext,
  db: PrismaClient,
  { rootRealPath, scanId }: { rootRealPath: string; scanId: number }
): Promise<string> {
  return withScanStatus(db, scanId, async () => {
    const scan = await db.folderImportScan.findUniqueOrThrow({ where: { id: scanId } });
    ctx.setDetail('ファイルを数えています');
    const nested = await findNestedScans(db, scan);
    const [found, targets] = await Promise.all([
      scanImportFiles(rootRealPath, scan.rootPath, {
        isCanceled: () => ctx.isCanceled(),
        skipDirs: new Set(nested.inner),
        onProgress: (count) =>
          ctx.setDetail(`ファイルを数えています（${count.toLocaleString()} 件）`)
      }),
      loadImportTargets(db, scan.platformId)
    ]);
    if (ctx.isCanceled()) return null;

    const matcher = createImportMatcher(targets, { canMatchById: scan.platformId !== null });
    const { units, looseFileCount, ignoredFileCount } = groupImportUnits(found.files, {
      rootPath: scan.rootPath,
      unit: scan.unit as ImportUnitKind,
      contentTypeId: scan.contentTypeId,
      resolveKnownId: matcher.resolveKnownId
    });
    ctx.setDetail('採録・作品と照合しています');
    const matches = await matchAll(ctx, units.length, (i) => matcher.match(units[i]));
    if (matches === null) return null;

    const sameAs = await findSameUnits(
      ctx,
      rootRealPath,
      units,
      matches,
      scan.compareMode as SameContentsMode
    );
    if (ctx.isCanceled()) return null;

    await saveScannedUnits(db, scan, units, matches, sameAs, startSaving(ctx));
    await releaseFromOuterScans(db, nested.outerIds, scan.rootPath);
    for (const place of found.unreadable) ctx.recordFailure(place, '読み取れませんでした');
    const now = new Date();
    await db.folderImportScan.update({
      where: { id: scanId },
      data: {
        status: 'ready',
        errorMessage: null,
        fileCount: found.files.length - ignoredFileCount,
        totalBytes: BigInt(units.reduce((sum, unit) => sum + unit.totalBytes, 0)),
        ignoredFileCount,
        looseFileCount,
        scannedAt: now,
        matchedAt: now
      }
    });
    return `${units.length.toLocaleString()} 件を見つけました`;
  });
}

async function rematchScan(
  ctx: TaskContext,
  db: PrismaClient,
  scan: { id: number; platformId: number | null; unit: string; contentTypeId: string }
): Promise<number | null> {
  const rows = await db.folderImportItem.findMany({
    where: { scanId: scan.id },
    select: {
      ...ARRANGED_ROW_SELECT,
      parsed: true,
      fileCount: true,
      totalBytes: true
    },
    orderBy: { id: 'asc' }
  });
  const matcher = createImportMatcher(await loadImportTargets(db, scan.platformId), {
    canMatchById: scan.platformId !== null
  });
  const settings = { unitKind: scan.unit as ImportUnitKind, contentTypeId: scan.contentTypeId };
  const units = rows.map((row) => restoreUnit(row, settings, matcher.resolveKnownId));
  const matches = await matchAll(ctx, rows.length, (i) => matcher.match(units[i]));
  if (matches === null) return null;
  await saveRematchedUnits(db, settings.unitKind, rows, units, matches, startSaving(ctx));
  await db.folderImportScan.update({
    where: { id: scan.id },
    data: { status: 'ready', errorMessage: null, matchedAt: new Date() }
  });
  return rows.filter((row) => EDITABLE_STATES.includes(row.state)).length;
}

/** 走査済みのすべてのフォルダで、照合だけをやり直す（採録を集めた後に使う。ファイルは読まない） */
export async function runImportRematch(ctx: TaskContext, db: PrismaClient): Promise<string> {
  const scans = await db.folderImportScan.findMany({
    where: { scannedAt: { not: null } },
    select: { id: true, rootPath: true, platformId: true, unit: true, contentTypeId: true },
    orderBy: { rootPath: 'asc' }
  });
  let total = 0;
  for (const scan of scans) {
    ctx.setDetail(scan.rootPath === '' ? '移行元' : scan.rootPath);
    const count = await rematchScan(ctx, db, scan);
    // 書くのはフォルダごとに最後の 1 回なので、中止しても前の結果がそのまま残る
    if (count === null) return CANCELED_MESSAGE;
    total += count;
  }
  return `${total.toLocaleString()} 件の照合をやり直しました`;
}

/**
 * 起動時: 前のプロセスで途切れた走査・取り込みを締める。裏の処理の状態はメモリにしか無いので、
 * 「実行中」のまま残った行は二度と進まない。取り込みは**自動では再開せず**、人が続きを始める。
 */
export async function closeInterruptedFolderImports(
  db: PrismaClient
): Promise<{ scans: number; runs: number }> {
  const scans = await db.folderImportScan.updateMany({
    where: { status: { in: ['scanning', 'matching'] } },
    data: { status: 'failed', errorMessage: RESTARTED_MESSAGE }
  });
  await db.folderImportItem.updateMany({ where: { state: 'running' }, data: { state: 'queued' } });
  const runs = await db.folderImportRun.updateMany({
    where: { status: 'running' },
    data: { status: 'interrupted', errorMessage: RESTARTED_MESSAGE }
  });
  return { scans: scans.count, runs: runs.count };
}
