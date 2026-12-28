import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useEditSubscriptionForm } from './useEditSubscriptionForm';
import type { ContentDetail } from '../types/ui';
import { api } from '../services/api';

vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({
    isLoaded: true,
    contentTypes: [],
    archiveTypes: [],
    archiveTypeAssignments: [],
    maturityRatings: [],
    creatorTypes: [{ id: 'author', name: '作者' }],
    platforms: [{ id: '3', name: 'サンプルサブスクA', type: 'subscription' as const }],
    publishers: [],
    creators: [],
    creatorsWithId: []
  })
}));

vi.mock('../services/api', () => ({
  api: {
    getContent: vi.fn(),
    getTagCategories: vi.fn().mockResolvedValue([]),
    getAllTags: vi.fn().mockResolvedValue([])
  },
  registerPageVersion: vi.fn()
}));

const mockContent: ContentDetail = {
  id: 2,
  title: 'サブスクタイトル',
  score: 4,
  releaseDate: '2024-06-01T00:00:00.000Z',
  releasedAt: null,
  path: '/data/contents/subscription/2',
  label: null,
  externalId: null,
  url: null,
  thumbnailUrl: null,
  accessedAt: null,
  createdAt: '2024-06-01T00:00:00.000Z',
  updatedAt: '2024-06-01T00:00:00.000Z',
  contentTypeId: 'novel',
  contentTypeName: '小説',
  maturityRatingId: 'r18',
  maturityRatingLabel: 'R-18',
  platformName: 'サンプルサブスクA',
  platformType: 'subscription',
  publisherName: '',
  publisherId: null,
  seriesTitle: '',
  seriesId: null,
  volNumber: null,
  authorName: '作者X',
  authorId: null,
  subscriptionPlanName: 'スタンダード',
  socialMediaAuthorName: null,
  socialMediaAuthorId: null,
  creatorList: [{ id: 2, name: '作者X', roleId: 'author', roleName: '作者' }],
  tags: [{ id: 5, name: 'SF', category: 'ジャンル', primaryParentTitle: null }],
  files: [],
  progress: [],
  bookmarks: [],
  priceRecords: [],
  childVariants: [],
  uploadState: null,
  parentContent: null,
  totalPages: 0,
  progressPercent: null,
  isCompleted: false,
  relatedSeries: [],
  relations: [],
  nextWork: null,
  variantGroup: []
};

describe('useEditSubscriptionForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getContent).mockResolvedValue(mockContent);
  });

  it('コンテンツデータをロードしてフォームに反映する', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.title).toBe('サブスクタイトル');
    expect(result.current.contentTypeId).toBe('novel');
    expect(result.current.authorName).toBe('作者X');
    expect(result.current.score).toBe(4);
  });

  it('authorName を変更すると modifiedFields に追加される', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setAuthorName('新しい作者'));
    expect(result.current.modifiedFields.has('authorName')).toBe(true);
  });

  it('authorName を元の値に戻すと modifiedFields から除外される', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setAuthorName('新しい作者'));
    act(() => result.current.setAuthorName('作者X'));
    expect(result.current.modifiedFields.has('authorName')).toBe(false);
  });

  it('resetField でフィールドを初期値に戻す', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setAuthorName('変更後'));
    act(() => result.current.resetField('authorName'));
    expect(result.current.authorName).toBe('作者X');
    expect(result.current.modifiedFields.has('authorName')).toBe(false);
  });

  it('タグはコンテンツデータから初期化される', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.tags).toEqual([{ id: 5, name: 'SF', primaryParentTitle: null }]);
  });

  it('クリエイターはコンテンツデータから初期化される', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.creators).toEqual([
      expect.objectContaining({ id: 2, name: '作者X', roleId: 'author' })
    ]);
  });
});

describe('useEditSubscriptionForm - 作者 id の復元と破棄', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getContent).mockResolvedValue({ ...mockContent, authorId: 42 });
  });

  it('ContentDetail の authorId を初期値として復元する', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.authorId).toBe(42);
  });

  it('何も触らなければ authorId は初期値のまま（同名先着への付け替えを防ぐ）', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.authorId).toBe(42);
    expect(result.current.modifiedFields.has('authorName')).toBe(false);
  });

  it('authorName を手入力すると authorId が落ちる', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setAuthorName('作者Xx'));
    expect(result.current.authorId).toBeNull();
  });

  it('同名別人を候補から選ぶと id が差し替わり modifiedFields に載る', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.selectAuthor({ id: 99, name: '作者X' }));
    expect(result.current.authorId).toBe(99);
    expect(result.current.authorName).toBe('作者X');
    expect(result.current.modifiedFields.has('authorName')).toBe(true);
  });

  it('resetField("authorName") で名前と id の両方が初期値に戻る', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.selectAuthor({ id: 99, name: '別作者' }));
    act(() => result.current.resetField('authorName'));
    expect(result.current.authorName).toBe('作者X');
    expect(result.current.authorId).toBe(42);
    expect(result.current.modifiedFields.has('authorName')).toBe(false);
  });
});

describe('useEditSubscriptionForm - creatorsModified', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getContent).mockResolvedValue(mockContent);
  });

  it('同名別人（id 違い）への差し替えを変更ありと判定する', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setCreators([{ id: 7, name: '作者X', roleId: 'author' }]));
    expect(result.current.creatorsModified).toBe(true);
  });

  it('同じ id / 名前 / ロールなら変更なしと判定する', async () => {
    const { result } = renderHook(() => useEditSubscriptionForm(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setCreators([{ id: 2, name: '作者X', roleId: 'author' }]));
    expect(result.current.creatorsModified).toBe(false);
  });
});
