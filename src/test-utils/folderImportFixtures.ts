import type {
  FolderImportItemDto,
  FolderImportRunDto,
  FolderImportTargetDto,
  FolderImportWorkMemberDto,
  KeptSourceDto,
  SourceCleanupScanDto
} from '../types/folderImport';

export function makeImportTarget(
  overrides: Partial<FolderImportTargetDto> = {}
): FolderImportTargetDto {
  return {
    contentId: null,
    collectedId: 1,
    title: '星屑の図書館',
    ownerName: '月灯り工房',
    externalId: '98765432',
    thumbnailUrl: null,
    ...overrides
  };
}

export function makeImportItem(overrides: Partial<FolderImportItemDto> = {}): FolderImportItemDto {
  return {
    id: 1,
    scanId: 1,
    sourcePath: '購入/98765432',
    name: '98765432',
    fileCount: 24,
    totalBytes: 1024,
    parsedTitle: null,
    externalId: null,
    matchKind: 'none',
    reviewReason: null,
    waitingHint: null,
    target: null,
    candidates: [],
    decision: 'none',
    decidedByUser: false,
    newTitle: null,
    state: 'idle',
    errorMessage: null,
    contentId: null,
    work: [],
    ...overrides
  };
}

/** 1 作品にまとめた件の 1 つ。既定は「絵/作者A」にある 12 枚の本体 */
export function makeWorkMember(
  overrides: Partial<FolderImportWorkMemberDto> = {}
): FolderImportWorkMemberDto {
  return {
    id: 1,
    sourcePath: '絵/作者A',
    name: '98765432',
    fileCount: 12,
    totalBytes: 1024,
    role: 'main',
    variantLabel: null,
    canBePage: true,
    pageRanges: [[0, 11]],
    sameAsPath: null,
    state: 'idle',
    errorMessage: null,
    ...overrides
  };
}

export function makeImportRun(overrides: Partial<FolderImportRunDto> = {}): FolderImportRunDto {
  return {
    id: 1,
    status: 'finished',
    errorMessage: null,
    backupName: null,
    startedAt: '2026-12-29T00:00:00.000Z',
    finishedAt: '2026-12-29T01:00:00.000Z',
    done: 0,
    failed: 0,
    remaining: 0,
    doneBytes: 0,
    ...overrides
  };
}

export function makeCleanupScan(
  overrides: Partial<SourceCleanupScanDto> = {}
): SourceCleanupScanDto {
  return {
    scanId: 1,
    rootPath: '購入',
    count: 0,
    bytes: 0,
    keptCount: 0,
    deletedCount: 0,
    notImportedCount: 0,
    ...overrides
  };
}

export function makeKeptSource(overrides: Partial<KeptSourceDto> = {}): KeptSourceDto {
  return {
    id: 1,
    scanId: 1,
    sourcePath: '購入/潮風の譜面',
    unitKey: '',
    title: '潮風の譜面',
    contentId: 1,
    reason: '中身が保存先と違います',
    ...overrides
  };
}
