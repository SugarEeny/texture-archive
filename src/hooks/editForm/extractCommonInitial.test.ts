import { describe, it, expect, vi, afterEach } from 'vitest';
import { extractCommonInitial } from './extractCommonInitial';
import type { ContentDetail } from '../../types/ui';

const makeContent = (overrides: Partial<ContentDetail> = {}): ContentDetail =>
  ({
    id: 1,
    title: 'テストタイトル',
    score: 4,
    contentTypeId: 'manga',
    maturityRatingId: 'all',
    platformName: 'サンプルストアA',
    releaseDate: '2024-03-15T00:00:00.000Z',
    releasedAt: '2024-03-15T10:30:00.000Z',
    creatorList: [{ id: 10, name: 'Author', roleId: 'author', roleName: '作者' }],
    tags: [{ id: 1, name: 'tag1', primaryParentTitle: 'parent', category: null }],
    publisherName: 'Publisher',
    seriesTitle: '',
    seriesId: null,
    authorName: '',
    subscriptionPlanName: '',
    socialMediaAuthorName: null,
    platformType: 'purchase',
    contentTypeName: '漫画',
    maturityRatingLabel: '全年齢',
    label: null,
    thumbnailUrl: null,
    accessedAt: null,
    path: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    files: [],
    progress: [],
    bookmarks: [],
    priceRecords: [],
    childVariants: [],
    variantGroup: [],
    parentContentId: null,
    parentContent: null,
    deletedAt: null,
    ...overrides
  }) as ContentDetail;

const masterDataRaw = {
  platforms: [
    { id: '5', name: 'サンプルストアA' },
    { id: '6', name: 'サンプルサブスクA' }
  ]
};

describe('extractCommonInitial', () => {
  it('title/score/contentTypeId/maturityRatingId を抽出する', () => {
    const result = extractCommonInitial(makeContent(), masterDataRaw);
    expect(result.title).toBe('テストタイトル');
    expect(result.score).toBe(4);
    expect(result.contentTypeId).toBe('manga');
    expect(result.maturityRatingId).toBe('all');
  });

  it('プラットフォーム名から platformId を解決する', () => {
    const result = extractCommonInitial(makeContent(), masterDataRaw);
    expect(result.platformId).toBe(5);
  });

  it('プラットフォームが見つからない場合 platformId は空文字', () => {
    const content = makeContent({ platformName: 'Unknown' });
    const result = extractCommonInitial(content, masterDataRaw);
    expect(result.platformId).toBe('');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('releasedAt は端末の TZ の時計で "YYYY-MM-DD HH:mm" にする', () => {
    vi.stubEnv('TZ', 'America/New_York');
    const result = extractCommonInitial(makeContent(), masterDataRaw);
    expect(result.releaseDate).toBe('2024-03-15 06:30');
  });

  it('releasedAt が null なら releaseDate の日付だけ（時刻なし）', () => {
    vi.stubEnv('TZ', 'America/New_York');
    const result = extractCommonInitial(makeContent({ releasedAt: null }), masterDataRaw);
    expect(result.releaseDate).toBe('2024-03-15');
  });

  it('releaseDate が null なら空文字', () => {
    const result = extractCommonInitial(
      makeContent({ releaseDate: null, releasedAt: null }),
      masterDataRaw
    );
    expect(result.releaseDate).toBe('');
  });

  it('creatorList を CreatorEntry 配列に変換する', () => {
    const result = extractCommonInitial(makeContent(), masterDataRaw);
    expect(result.creators).toEqual([{ id: 10, name: 'Author', roleId: 'author' }]);
  });

  it('tags を TagEntry 配列に変換する', () => {
    const result = extractCommonInitial(makeContent(), masterDataRaw);
    expect(result.tags).toEqual([{ id: 1, name: 'tag1', primaryParentTitle: 'parent' }]);
  });

  it('tag の primaryParentTitle が null なら null のまま', () => {
    const content = makeContent({
      tags: [{ id: 2, name: 'tag2', primaryParentTitle: null, category: null }]
    });
    const result = extractCommonInitial(content, masterDataRaw);
    expect(result.tags[0].primaryParentTitle).toBeNull();
  });

  it('description は作品の紹介文（null は空文字）', () => {
    expect(extractCommonInitial(makeContent({ description: '紹介' }), masterDataRaw).description).toBe('紹介');
    expect(extractCommonInitial(makeContent({ description: null }), masterDataRaw).description).toBe('');
    expect(extractCommonInitial(makeContent(), masterDataRaw).description).toBe('');
  });
});
