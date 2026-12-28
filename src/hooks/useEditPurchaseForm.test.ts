import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useEditPurchaseForm } from './useEditPurchaseForm';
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
    platforms: [{ id: '5', name: 'サンプルストアA', type: 'purchase' as const }],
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
  id: 1,
  title: 'テストタイトル',
  score: 3,
  releaseDate: '2024-01-01T00:00:00.000Z',
  releasedAt: null,
  path: '/data/contents/purchase/1',
  label: null,
  externalId: null,
  url: null,
  thumbnailUrl: null,
  accessedAt: null,
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
  contentTypeId: 'manga',
  contentTypeName: '漫画',
  maturityRatingId: 'pg13',
  maturityRatingLabel: 'PG-13',
  platformName: 'サンプルストアA',
  platformType: 'purchase',
  publisherName: 'サークルA',
  publisherId: null,
  seriesTitle: 'シリーズA',
  seriesId: null,
  volNumber: null,
  authorName: '',
  authorId: null,
  subscriptionPlanName: '',
  socialMediaAuthorName: null,
  socialMediaAuthorId: null,
  creatorList: [{ id: 1, name: '作者A', roleId: 'author', roleName: '作者' }],
  tags: [{ id: 1, name: 'タグA', category: 'ジャンル', primaryParentTitle: null }],
  files: [],
  progress: [],
  bookmarks: [],
  priceRecords: [],
  childVariants: [],
  uploadState: null,
  parentContent: null,
  progressPercent: null,
  isCompleted: false,
  totalPages: 0,
  relatedSeries: [],
  relations: [],
  nextWork: null,
  variantGroup: []
};

describe('useEditPurchaseForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getContent).mockResolvedValue(mockContent);
  });

  it('コンテンツデータをロードしてフォームに反映する', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.title).toBe('テストタイトル');
    expect(result.current.contentTypeId).toBe('manga');
    expect(result.current.publisherName).toBe('サークルA');
    expect(result.current.seriesName).toBe('シリーズA');
    expect(result.current.score).toBe(3);
  });

  it('フィールドを変更すると modifiedFields に追加される', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setTitle('新タイトル'));
    expect(result.current.modifiedFields.has('title')).toBe(true);
  });

  it('フィールドを元の値に戻すと modifiedFields から除外される', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setTitle('新タイトル'));
    act(() => result.current.setTitle('テストタイトル'));
    expect(result.current.modifiedFields.has('title')).toBe(false);
  });

  it('resetField でフィールドを初期値に戻す', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setTitle('新タイトル'));
    act(() => result.current.resetField('title'));
    expect(result.current.title).toBe('テストタイトル');
    expect(result.current.modifiedFields.has('title')).toBe(false);
  });

  it('externalId / url をコンテンツデータから初期化する', async () => {
    vi.mocked(api.getContent).mockResolvedValue({
      ...mockContent,
      externalId: 'AB123456',
      url: 'https://example.com/work'
    });
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.externalId).toBe('AB123456');
    expect(result.current.url).toBe('https://example.com/work');
  });

  it('externalId / url が null なら空文字で初期化する', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.externalId).toBe('');
    expect(result.current.url).toBe('');
  });

  it('externalId を変更すると modifiedFields に載り resetField で戻る', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setExternalId('RJ999'));
    expect(result.current.modifiedFields.has('externalId')).toBe(true);
    act(() => result.current.resetField('externalId'));
    expect(result.current.externalId).toBe('');
    expect(result.current.modifiedFields.has('externalId')).toBe(false);
  });

  it('url を変更すると modifiedFields に載り resetField で戻る', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setUrl('https://example.com/'));
    expect(result.current.modifiedFields.has('url')).toBe(true);
    act(() => result.current.resetField('url'));
    expect(result.current.url).toBe('');
    expect(result.current.modifiedFields.has('url')).toBe(false);
  });

  it('タグはコンテンツデータから初期化される', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.tags).toEqual([{ id: 1, name: 'タグA', primaryParentTitle: null }]);
  });

  it('クリエイターはコンテンツデータから初期化される', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.creators).toEqual([
      expect.objectContaining({ id: 1, name: '作者A', roleId: 'author' })
    ]);
  });
});

describe('useEditPurchaseForm - パブリッシャー id の復元と破棄', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getContent).mockResolvedValue({ ...mockContent, publisherId: 42 });
  });

  it('ContentDetail の publisherId を初期値として復元する', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.publisherId).toBe(42);
  });

  it('何も触らなければ publisherId は初期値のまま（同名先着への付け替えを防ぐ）', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.publisherId).toBe(42);
    expect(result.current.modifiedFields.has('purchaseOwner')).toBe(false);
  });

  it('publisherName を手入力すると publisherId が落ちる', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setPublisherName('サークルAx'));
    expect(result.current.publisherId).toBeNull();
  });

  it('同名別人を候補から選ぶと id が差し替わり modifiedFields に載る', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.selectPublisher({ id: 99, name: 'サークルA' }));
    expect(result.current.publisherId).toBe(99);
    expect(result.current.publisherName).toBe('サークルA');
    expect(result.current.modifiedFields.has('purchaseOwner')).toBe(true);
  });

  it('resetField("publisherName") で名前と id の両方が初期値に戻る', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.selectPublisher({ id: 99, name: '別サークル' }));
    act(() => result.current.resetField('purchaseOwner'));
    expect(result.current.publisherName).toBe('サークルA');
    expect(result.current.publisherId).toBe(42);
    expect(result.current.modifiedFields.has('purchaseOwner')).toBe(false);
  });
});

describe('useEditPurchaseForm - creatorsModified', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getContent).mockResolvedValue(mockContent);
  });

  it('同名別人（id 違い）への差し替えを変更ありと判定する', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setCreators([{ id: 2, name: '作者A', roleId: 'author' }]));
    expect(result.current.creatorsModified).toBe(true);
  });

  it('同じ id / 名前 / ロールなら変更なしと判定する', async () => {
    const { result } = renderHook(() => useEditPurchaseForm(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setCreators([{ id: 1, name: '作者A', roleId: 'author' }]));
    expect(result.current.creatorsModified).toBe(false);
  });

  describe('購入の持ち主（サークル / 作者）', () => {
    const authorContent = {
      ...mockContent,
      publisherName: '',
      publisherId: null,
      purchaseAuthorName: 'Mika Aoyama',
      purchaseAuthorId: 9
    };

    it('サークルの作品は種類がサークルで始まる', async () => {
      const { result } = renderHook(() => useEditPurchaseForm(1));
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.purchaseOwnerKind).toBe('publisher');
      expect(result.current.modifiedFields.has('purchaseOwner')).toBe(false);
    });

    it('purchaseAuthorId のある作品は種類が作者で始まる', async () => {
      vi.mocked(api.getContent).mockResolvedValue(authorContent);
      const { result } = renderHook(() => useEditPurchaseForm(1));
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.purchaseOwnerKind).toBe('author');
      expect(result.current.purchaseAuthorName).toBe('Mika Aoyama');
      expect(result.current.purchaseAuthorId).toBe(9);
      expect(result.current.publisherName).toBe('');
      expect(result.current.modifiedFields.has('purchaseOwner')).toBe(false);
    });

    it('種類を切り替えると purchaseOwner が変更ありになり、resetField で種類と値が戻る', async () => {
      vi.mocked(api.getContent).mockResolvedValue(authorContent);
      const { result } = renderHook(() => useEditPurchaseForm(1));
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      act(() => result.current.setPublisherName('新サークル'));
      expect(result.current.purchaseOwnerKind).toBe('publisher');
      expect(result.current.modifiedFields.has('purchaseOwner')).toBe(true);
      act(() => result.current.resetField('purchaseOwner'));
      expect(result.current.purchaseOwnerKind).toBe('author');
      expect(result.current.purchaseAuthorName).toBe('Mika Aoyama');
      expect(result.current.publisherName).toBe('');
      expect(result.current.modifiedFields.has('purchaseOwner')).toBe(false);
    });

    it('サークル名を編集すると purchaseOwner が変更ありになる', async () => {
      const { result } = renderHook(() => useEditPurchaseForm(1));
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      act(() => result.current.setPublisherName('別サークル'));
      expect(result.current.modifiedFields.has('purchaseOwner')).toBe(true);
    });
  });
});
