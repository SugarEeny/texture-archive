import type {
  DuplicateDismissal,
  DuplicateFileSourcePreview,
  DuplicateMergePreview,
  DuplicatePair,
  DuplicateContentBrief,
  DuplicateScanStats
} from '@/types/duplicates';

/**
 * 重複整理のテスト用ファクトリ。
 * `createdAt` は JSON を通るので **string**（Date ではない）ことに注意。
 */

export function createMockDuplicateBrief(
  over: Partial<DuplicateContentBrief> & Pick<DuplicateContentBrief, 'id'>
): DuplicateContentBrief {
  return {
    title: `作品${over.id}`,
    contentTypeId: 'manga',
    platformId: 1,
    platformName: 'DLsite',
    thumbnailUrl: `/api/media/${over.id}/thumbnail`,
    createdAt: '2026-01-01T00:00:00.000Z',
    fileCount: 1,
    totalBytes: 1000,
    totalLength: 100,
    ...over
  };
}

export function createMockDuplicatePair(over: Partial<DuplicatePair> = {}): DuplicatePair {
  return {
    a: createMockDuplicateBrief({ id: 1, title: '作品A', totalBytes: 1000 }),
    b: createMockDuplicateBrief({
      id: 2,
      title: '作品B',
      platformId: 2,
      platformName: 'FANZA',
      totalBytes: 5000
    }),
    kind: 'image',
    hits: 3,
    matched: 14,
    compared: 16,
    ratio: 0.875,
    verified: true,
    reason: '代表点 16 点中 14 点が一致',
    samePlatform: false,
    ...over
  };
}

export function createMockDuplicateStats(
  over: Partial<DuplicateScanStats> = {}
): DuplicateScanStats {
  return {
    scannedWorks: 42,
    fingerprintRows: 500,
    candidatePairs: 4,
    verifiedPairs: 1,
    dismissedPairs: 2,
    truncated: false,
    droppedBuckets: 0,
    droppedRows: 0,
    degenerateSkipped: 5,
    perBlock: [{ blockNo: 0, distinctKeys: 40, maxBucket: 3 }],
    ...over
  };
}

export function createMockDuplicateDismissal(
  over: Partial<DuplicateDismissal> = {}
): DuplicateDismissal {
  return {
    a: createMockDuplicateBrief({ id: 7, title: '却下A' }),
    b: createMockDuplicateBrief({ id: 8, title: '却下B' }),
    dismissedAt: '2026-02-02T00:00:00.000Z',
    ...over
  };
}

export function createMockFileSourcePreview(
  over: Partial<DuplicateFileSourcePreview> = {}
): DuplicateFileSourcePreview {
  return {
    ok: true,
    freedBytes: 2048,
    fileCount: 3,
    progressCount: 2,
    bookmarkCount: 1,
    annotationCount: 4,
    ...over
  };
}

export function createMockMergePreview(
  over: Partial<DuplicateMergePreview> = {}
): DuplicateMergePreview {
  return {
    ok: true,
    diff: [
      { key: 'title', label: 'タイトル', keepValue: '作品B', dropValue: '作品A', same: false },
      { key: 'score', label: '評価', keepValue: null, dropValue: '5', same: false },
      { key: 'label', label: 'ラベル', keepValue: '通常版', dropValue: '通常版', same: true },
      { key: 'tags', label: 'タグ', keepValue: '2 件', dropValue: '3 件', same: false }
    ],
    counts: {
      tags: 3,
      creators: 1,
      bookmarks: 2,
      progress: 1,
      priceRecords: 1,
      listItems: 0,
      articles: 0,
      relations: 0,
      viewSessions: 4,
      annotations: 6,
      files: 3
    },
    ...over
  };
}
