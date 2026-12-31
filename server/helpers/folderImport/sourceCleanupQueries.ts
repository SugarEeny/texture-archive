import type { Prisma, PrismaClient } from '../prismaClient';
import { DELETABLE_WHERE } from './deletableItems';
import type { KeptSourceDto, SourceCleanupScanDto } from './importDtoTypes';

/** 本体と一緒に消す、続きのページ */
const DELETABLE_PAGE_WHERE = {
  sourceDeletedAt: null,
  role: 'page',
  state: 'done',
  contentId: { not: null }
} satisfies Prisma.FolderImportItemWhereInput;

/** スキャンしたフォルダごとの、消せる件・消した件・消さなかった件の数 */
export async function listCleanupScans(db: PrismaClient): Promise<SourceCleanupScanDto[]> {
  const group = async (where: Prisma.FolderImportItemWhereInput) => {
    const rows = await db.folderImportItem.groupBy({
      by: ['scanId'],
      where,
      _count: true,
      _sum: { totalBytes: true }
    });
    const byScan = new Map(rows.map((row) => [row.scanId, row]));
    return (scanId: number) => {
      const row = byScan.get(scanId);
      return { count: row?._count ?? 0, bytes: Number(row?._sum.totalBytes ?? 0) };
    };
  };
  const [scans, deletable, pages, kept, deleted, notImported] = await Promise.all([
    db.folderImportScan.findMany({
      orderBy: { rootPath: 'asc' },
      select: { id: true, rootPath: true }
    }),
    group(DELETABLE_WHERE),
    group(DELETABLE_PAGE_WHERE),
    group({ AND: [DELETABLE_WHERE, { sourceKeptReason: { not: null } }] }),
    group({ sourceDeletedAt: { not: null }, OR: [{ role: null }, { role: { not: 'page' } }] }),
    group({ leadId: null, state: { not: 'done' } })
  ]);
  return scans.map(({ id, rootPath }) => ({
    scanId: id,
    rootPath,
    count: deletable(id).count,
    bytes: deletable(id).bytes + pages(id).bytes,
    keptCount: kept(id).count,
    deletedCount: deleted(id).count,
    notImportedCount: notImported(id).count
  }));
}

export function countDeletableItems(db: PrismaClient, scanIds: number[]): Promise<number> {
  return db.folderImportItem.count({
    where: { AND: [DELETABLE_WHERE, { scanId: { in: scanIds } }] }
  });
}

/** 確かめて消さなかった件と、その理由（場所の順） */
export async function listKeptSources(db: PrismaClient): Promise<KeptSourceDto[]> {
  const rows = await db.folderImportItem.findMany({
    where: { AND: [DELETABLE_WHERE, { sourceKeptReason: { not: null } }] },
    select: {
      id: true,
      scanId: true,
      sourcePath: true,
      unitKey: true,
      contentId: true,
      sourceKeptReason: true,
      content: { select: { title: true } },
      lead: { select: { contentId: true, content: { select: { title: true } } } }
    },
    orderBy: [{ sourcePath: 'asc' }, { unitKey: 'asc' }]
  });
  return rows.map(({ content, lead, sourceKeptReason, ...row }) => ({
    ...row,
    contentId: row.contentId ?? lead?.contentId ?? null,
    title: content?.title ?? lead?.content?.title ?? null,
    reason: sourceKeptReason!
  }));
}
