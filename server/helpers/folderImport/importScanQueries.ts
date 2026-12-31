import type { PrismaClient } from '../prismaClient';
import type { FolderImportScanDto } from './importDtoTypes';
import { SELECTED_WHERE } from './importItemQueries';

/** これまでの走査（フォルダの名前順）と、それぞれの件数（作品の数。まとめた件は数えない） */
export async function listImportScans(db: PrismaClient): Promise<FolderImportScanDto[]> {
  const count = (where: object) =>
    db.folderImportItem.groupBy({ by: ['scanId'], where, _count: true });
  const [scans, all, selected, done] = await Promise.all([
    db.folderImportScan.findMany({ orderBy: { rootPath: 'asc' } }),
    count({ leadId: null }),
    count(SELECTED_WHERE),
    count({ leadId: null, state: 'done' })
  ]);
  const countOf = (groups: { scanId: number; _count: number }[], scanId: number) =>
    groups.find((group) => group.scanId === scanId)?._count ?? 0;
  return scans.map((scan) => ({
    id: scan.id,
    rootPath: scan.rootPath,
    contentTypeId: scan.contentTypeId,
    route: scan.route as FolderImportScanDto['route'],
    platformId: scan.platformId,
    unit: scan.unit as FolderImportScanDto['unit'],
    fallbackRatingId: scan.fallbackRatingId,
    compareMode: scan.compareMode as FolderImportScanDto['compareMode'],
    status: scan.status as FolderImportScanDto['status'],
    errorMessage: scan.errorMessage,
    fileCount: scan.fileCount,
    totalBytes: Number(scan.totalBytes),
    ignoredFileCount: scan.ignoredFileCount,
    looseFileCount: scan.looseFileCount,
    scannedAt: scan.scannedAt?.toISOString() ?? null,
    matchedAt: scan.matchedAt?.toISOString() ?? null,
    itemCount: countOf(all, scan.id),
    selectedCount: countOf(selected, scan.id),
    doneCount: countOf(done, scan.id)
  }));
}
