import type { Prisma, PrismaClient } from '../prismaClient';
import { nameWithoutAnnouncement } from '../creatorNameBase';
import { lookupPublisherId } from '../entityResolver';
import { lookupCreatorIdsByStableName } from '../lookupCreatorByName';
import { diskFreeBytes } from '../uploads/uploadLimits';
import type {
  FolderImportDecision,
  FolderImportPreviewDto,
  FolderImportRunDto,
  FolderImportRunFailure,
  ImportMatchKind
} from './importDtoTypes';
import { collectedOwnerName, LEFTOVER_VARIANT_WHERE, SELECTED_WHERE } from './importItemQueries';
import { newOwnerSchema } from './importDecisions';
import { countRunItems, findLatestRun } from './runFolderImport';

const CHUNK = 500;

/** 取り込むと新しく作られる、サークルと作者の数。名前だけで数えるので目安 */
async function countNewOwners(
  db: PrismaClient
): Promise<{ newOwnerCount: number; unknownOwnerCount: number }> {
  const rows = await db.folderImportItem.findMany({
    where: { AND: [SELECTED_WHERE, { contentId: null, targetContentId: null }] },
    select: {
      decision: true,
      newOwner: true,
      targetCollectedId: true,
      scan: { select: { route: true } }
    }
  });
  const names = { publisher: new Set<string>(), author: new Set<string>() };
  let unknownOwnerCount = 0;
  const collectedRoutes = new Map<number, string>();
  for (const row of rows) {
    if (row.decision === 'target') {
      if (row.targetCollectedId !== null) {
        collectedRoutes.set(row.targetCollectedId, row.scan.route);
      }
      continue;
    }
    const owner = row.newOwner === null ? null : newOwnerSchema.parse(JSON.parse(row.newOwner));
    if (owner === null || owner.kind === 'unknown') unknownOwnerCount += 1;
    else if (owner.id === null) names[owner.kind].add(owner.name);
  }

  const collectedIds = [...collectedRoutes.keys()];
  for (let i = 0; i < collectedIds.length; i += CHUNK) {
    const collected = await db.collectedMetadata.findMany({
      where: { id: { in: collectedIds.slice(i, i + CHUNK) } },
      select: { id: true, payload: true }
    });
    for (const { id, payload } of collected) {
      const owner = collectedOwnerName(payload, collectedRoutes.get(id) === 'purchase');
      if (owner === null) unknownOwnerCount += 1;
      else {
        names[owner.kind].add(
          owner.kind === 'author' ? nameWithoutAnnouncement(owner.name) : owner.name
        );
      }
    }
  }

  let newOwnerCount = 0;
  for (const name of names.publisher) {
    if ((await lookupPublisherId(name, db)) === null) newOwnerCount += 1;
  }
  for (const name of names.author) {
    if ((await lookupCreatorIdsByStableName(name, db)).length === 0) newOwnerCount += 1;
  }
  return { newOwnerCount, unknownOwnerCount };
}

/** 始める前の確認に出す内訳。何も書かない */
export async function previewFolderImport(
  db: PrismaClient,
  dataDir: string,
  sourceWritable: boolean
): Promise<FolderImportPreviewDto> {
  const attachedWhere = {
    OR: [{ lead: SELECTED_WHERE, role: { in: ['page', 'variant'] } }, LEFTOVER_VARIANT_WHERE]
  } satisfies Prisma.FolderImportItemWhereInput;
  const [groups, attached, rebuilt, owners, freeBytes] = await Promise.all([
    db.folderImportItem.groupBy({
      by: ['decision', 'matchKind'],
      where: SELECTED_WHERE,
      _count: true,
      _sum: { totalBytes: true },
      orderBy: [{ decision: 'asc' }, { matchKind: 'asc' }]
    }),
    db.folderImportItem.groupBy({
      by: ['role'],
      where: attachedWhere,
      _count: true,
      _sum: { totalBytes: true }
    }),
    // 漫画・CG のバラ画像は書庫に作り直すので、同じプールでも容量を使う
    db.folderImportItem.aggregate({
      where: {
        AND: [
          { OR: [SELECTED_WHERE, attachedWhere] },
          {
            OR: [
              { fileCount: { gt: 1 } },
              { role: 'page' },
              { members: { some: { role: 'page' } } }
            ]
          },
          { scan: { contentTypeId: { in: ['manga', 'cg'] } } }
        ]
      },
      _sum: { totalBytes: true }
    }),
    countNewOwners(db),
    diskFreeBytes(dataDir)
  ]);
  const rows = groups.map((group) => ({
    decision: group.decision as FolderImportDecision,
    matchKind: group.matchKind as ImportMatchKind,
    count: group._count,
    bytes: Number(group._sum.totalBytes ?? 0)
  }));
  return {
    groups: rows,
    total: rows.reduce((sum, row) => sum + row.count, 0),
    variantCount: attached.find((group) => group.role === 'variant')?._count ?? 0,
    bytes:
      rows.reduce((sum, row) => sum + row.bytes, 0) +
      attached.reduce((sum, group) => sum + Number(group._sum.totalBytes ?? 0), 0),
    rebuiltBytes: Number(rebuilt._sum.totalBytes ?? 0),
    freeBytes,
    sourceWritable,
    ...owners
  };
}

/** 最後に始めた取り込みの様子 */
export async function getLatestRun(db: PrismaClient): Promise<FolderImportRunDto | null> {
  const run = await findLatestRun(db);
  if (!run) return null;
  const [done, failed, remaining, doneBytes] = await Promise.all([
    countRunItems(db, run.id, ['done']),
    countRunItems(db, run.id, ['failed']),
    countRunItems(db, run.id, ['queued', 'running']),
    db.folderImportItem.aggregate({
      where: { runId: run.id, state: 'done' },
      _sum: { totalBytes: true }
    })
  ]);
  return {
    id: run.id,
    status: run.status as FolderImportRunDto['status'],
    errorMessage: run.errorMessage,
    backupName: run.backupName,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    done,
    failed,
    remaining,
    doneBytes: Number(doneBytes._sum.totalBytes ?? 0)
  };
}

export async function listRunFailures(db: PrismaClient): Promise<FolderImportRunFailure[]> {
  const run = await findLatestRun(db);
  if (!run) return [];
  const rows = await db.folderImportItem.findMany({
    where: { runId: run.id, state: 'failed' },
    select: { id: true, sourcePath: true, unitKey: true, errorMessage: true },
    orderBy: [{ sourcePath: 'asc' }, { unitKey: 'asc' }]
  });
  return rows.map(({ errorMessage, ...row }) => ({ ...row, message: errorMessage ?? '' }));
}
