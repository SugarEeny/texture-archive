// `GET /inbox/collected/:id/resolved` のフィクスチャ。実際のサーバ応答は workFormat / ageRating /
// hasListPrice を常に返す（値が無ければ null）ため、テストのたびに全フィールドを書く手間を避ける。
// Content 系 mock（test-utils/mockContent.ts）と同じ「ファクトリ + overrides」の形

import type { CollectedItem, CollectedResolved } from '../services/api/inboxApi';

const BASE_ITEM: CollectedItem = {
  id: 1,
  platformId: 1,
  platform: 'サイトA',
  platformProvisional: false,
  externalId: 'RJ01',
  url: 'https://example.test/item/RJ01',
  payload: { creators: [], tagNames: [] },
  missing: [],
  articleBodyLength: null,
  hasThumbnail: false,
  thumbnailUrl: null,
  linkedContent: null,
  moduleVersion: 1,
  collectedAt: '2026-01-01T00:00:00.000Z',
  receivedAt: '2026-01-01T00:00:00.000Z',
  purchased: false,
  fileSetGroups: []
};

const BASE_RESOLVED: CollectedResolved['resolved'] = {
  creators: [],
  primaryCreator: null,
  tags: [],
  publisher: null,
  series: null,
  workFormat: null,
  ageRating: null
};

type Overrides = Partial<Omit<CollectedResolved, 'collected' | 'resolved'>> & {
  collected?: Partial<CollectedItem>;
  resolved?: Partial<CollectedResolved['resolved']>;
};

export function makeCollectedResolved(overrides: Overrides = {}): CollectedResolved {
  const { collected, resolved, ...rest } = overrides;
  return {
    collected: { ...BASE_ITEM, ...collected },
    articleBody: null,
    resolved: { ...BASE_RESOLVED, ...resolved },
    linkedContent: null,
    purchase: null,
    planSuggestion: null,
    hasDescription: null,
    hasListPrice: null,
    hasPaidPrice: null,
    hasCollectedArticle: null,
    ...rest
  };
}
