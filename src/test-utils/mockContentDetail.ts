import type {
  ContentDetail,
  ContentDetailFile,
  ContentDetailPriceRecord,
  ContentDetailVariant
} from '../types/ui';

/**
 * 価格記録のモック。既定は「手入力の購入 1,320 JPY」。
 * 採録由来にしたいときは `{ collected: { id: 3, title: '採録の題名' } }` を渡す
 */
export function createMockPriceRecord(
  overrides: Partial<ContentDetailPriceRecord> = {}
): ContentDetailPriceRecord {
  return {
    id: 'p1',
    priceType: 'paid',
    price: '1320',
    currency: 'JPY',
    baseAmount: null,
    baseCurrency: 'JPY',
    note: null,
    acquiredAt: '2024-08-14T00:00:00.000Z',
    acquiredTimeKnown: false,
    expiresAt: null,
    subscriptionPlanName: null,
    collected: null,
    ...overrides
  };
}

export function createMockContentDetail(overrides: Partial<ContentDetail> = {}): ContentDetail {
  return {
    id: 1,
    title: 'test',
    score: null,
    releaseDate: null,
    releasedAt: null,
    path: null,
    label: null,
    externalId: null,
    url: null,
    thumbnailUrl: null,
    accessedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    contentTypeId: 'manga',
    contentTypeName: '',
    maturityRatingId: 'all',
    maturityRatingLabel: '',
    platformName: '',
    platformType: 'other',
    publisherName: '',
    publisherId: null,
    purchaseAuthorName: '',
    purchaseAuthorId: null,
    seriesTitle: '',
    seriesId: null,
    volNumber: null,
    authorName: '',
    authorId: null,
    subscriptionPlanName: '',
    socialMediaAuthorName: null,
    socialMediaAuthorId: null,
    creatorList: [],
    tags: [],
    files: [],
    progress: [],
    bookmarks: [],
    priceRecords: [],
    childVariants: [],
    parentContent: null,
    progressPercent: null,
    isCompleted: false,
    totalPages: 0,
    readingDirection: null,
    relatedSeries: [],
    relations: [],
    nextWork: null,
    variantGroup: [],
    uploadState: null,
    ...overrides
  };
}

export function createMockContentDetailFile(
  overrides: Partial<ContentDetailFile> = {}
): ContentDetailFile {
  return {
    fileIndex: 0,
    fileName: 'file.cbz',
    length: null,
    fileSize: null,
    ...overrides
  };
}

export function createMockContentDetailVariant(
  overrides: Partial<ContentDetailVariant> = {}
): ContentDetailVariant {
  return {
    id: 2,
    title: 'variant',
    label: null,
    score: null,
    contentType: '',
    contentTypeId: 'manga',
    maturityRatingId: 'all',
    thumbnailUrl: null,
    creators: [],
    tags: [],
    files: [],
    ...overrides
  };
}
