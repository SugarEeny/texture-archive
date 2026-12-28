import type {
  PurchaseContent,
  SubscriptionContent,
  SocialMediaContent,
  CardVariantMember
} from '../types/ui';

const baseCommon = {
  creatorList: [] as never[],
  tags: [] as never[],
  price: null,
  platformId: null,
  platformName: '',
  rating: null,
  progressPercent: null,
  isCompleted: false,
  hasOwnProgress: false,
  lastReadPosition: null,
  lastReadFileIndex: null,
  currentFileLength: null,
  fileCount: 0,
  positionPercent: null,
  files: [],
  maturity: '',
  type: 'manga',
  thumbnailUrl: null,
  releaseDate: null,
  accessedAt: null,
  createdAt: '',
  updatedAt: ''
};

export function createMockPurchaseContent(
  overrides: Partial<PurchaseContent> = {}
): PurchaseContent {
  return {
    ...baseCommon,
    id: 1,
    title: 'test',
    platformType: 'purchase',
    publisherName: '',
    purchaseDate: null,
    ...overrides
  };
}

/** 一覧 API の variantGroup 要素（本体 or バリアント）。isMain: true で本体になる */
export function createMockCardVariantMember(
  overrides: Partial<CardVariantMember> = {}
): CardVariantMember {
  return {
    id: 1,
    title: 'test',
    label: null,
    contentTypeId: 'manga',
    thumbnailUrl: null,
    isMain: false,
    progressPercent: null,
    positionPercent: null,
    isCompleted: false,
    lastReadPosition: null,
    lastReadFileIndex: null,
    currentFileLength: null,
    fileCount: 0,
    files: [],
    ...overrides
  };
}

export function createMockSubscriptionContent(
  overrides: Partial<SubscriptionContent> = {}
): SubscriptionContent {
  return {
    ...baseCommon,
    id: 1,
    title: 'test',
    platformType: 'subscription',
    subscriptionAuthorName: '',
    ...overrides
  };
}

export function createMockSocialMediaContent(
  overrides: Partial<SocialMediaContent> = {}
): SocialMediaContent {
  return {
    ...baseCommon,
    id: 1,
    title: 'test',
    platformType: 'social_media',
    socialMediaAuthorName: '',
    ...overrides
  };
}
