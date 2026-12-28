import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useEditSocialMediaForm } from './useEditSocialMediaForm';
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
    platforms: [{ id: '5', name: 'X', type: 'social_media' as const }],
    publishers: [],
    creators: ['WEB作者Y'],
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
  id: 3,
  title: 'ソーシャルメディアタイトル',
  score: 3,
  releaseDate: '2024-07-01T00:00:00.000Z',
  releasedAt: null,
  path: '/data/contents/social_media/3',
  label: null,
  externalId: null,
  url: null,
  thumbnailUrl: null,
  accessedAt: null,
  createdAt: '2024-07-01T00:00:00.000Z',
  updatedAt: '2024-07-01T00:00:00.000Z',
  contentTypeId: 'manga',
  contentTypeName: '漫画',
  maturityRatingId: 'all',
  maturityRatingLabel: '全年齢',
  platformName: 'X',
  platformType: 'social_media',
  publisherName: '',
  publisherId: null,
  seriesTitle: 'WEBシリーズA',
  seriesId: null,
  volNumber: null,
  authorName: '',
  authorId: null,
  subscriptionPlanName: '',
  socialMediaAuthorName: 'WEB作者Y',
  socialMediaAuthorId: null,
  creatorList: [{ id: 3, name: 'WEB作者Y', roleId: 'author', roleName: '作者' }],
  tags: [{ id: 7, name: 'ファンタジー', category: 'ジャンル', primaryParentTitle: null }],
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

describe('useEditSocialMediaForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getContent).mockResolvedValue(mockContent);
  });

  it('コンテンツデータをロードしてフォームに反映する', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.title).toBe('ソーシャルメディアタイトル');
    expect(result.current.contentTypeId).toBe('manga');
    expect(result.current.authorName).toBe('WEB作者Y');
    expect(result.current.seriesName).toBe('WEBシリーズA');
    expect(result.current.score).toBe(3);
  });

  it('authorName を変更すると modifiedFields に追加される', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setAuthorName('新しい作者'));
    expect(result.current.modifiedFields.has('authorName')).toBe(true);
  });

  it('seriesName を変更すると modifiedFields に追加される', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setSeriesName('新シリーズ'));
    expect(result.current.modifiedFields.has('seriesName')).toBe(true);
  });

  it('resetField でフィールドを初期値に戻す', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setAuthorName('変更後'));
    act(() => result.current.resetField('authorName'));
    expect(result.current.authorName).toBe('WEB作者Y');
    expect(result.current.modifiedFields.has('authorName')).toBe(false);
  });

  it('タグはコンテンツデータから初期化される', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.tags).toEqual([
      { id: 7, name: 'ファンタジー', primaryParentTitle: null }
    ]);
  });

  it('クリエイターはコンテンツデータから初期化される', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.creators).toEqual([
      expect.objectContaining({ id: 3, name: 'WEB作者Y', roleId: 'author' })
    ]);
  });
});

describe('useEditSocialMediaForm - 作者 id の復元と破棄', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getContent).mockResolvedValue({ ...mockContent, socialMediaAuthorId: 42 });
  });

  it('ContentDetail の socialMediaAuthorId を初期値として復元する', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.authorId).toBe(42);
  });

  it('何も触らなければ authorId は初期値のまま（同名先着への付け替えを防ぐ）', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.authorId).toBe(42);
    expect(result.current.modifiedFields.has('authorName')).toBe(false);
  });

  it('authorName を手入力すると authorId が落ちる', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setAuthorName('WEB作者Yx'));
    expect(result.current.authorId).toBeNull();
  });

  it('同名別人を候補から選ぶと id が差し替わり modifiedFields に載る', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.selectAuthor({ id: 99, name: 'WEB作者Y' }));
    expect(result.current.authorId).toBe(99);
    expect(result.current.authorName).toBe('WEB作者Y');
    expect(result.current.modifiedFields.has('authorName')).toBe(true);
  });

  it('resetField("authorName") で名前と id の両方が初期値に戻る', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.selectAuthor({ id: 99, name: '別作者' }));
    act(() => result.current.resetField('authorName'));
    expect(result.current.authorName).toBe('WEB作者Y');
    expect(result.current.authorId).toBe(42);
    expect(result.current.modifiedFields.has('authorName')).toBe(false);
  });
});

describe('useEditSocialMediaForm - creatorsModified', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getContent).mockResolvedValue(mockContent);
  });

  it('同名別人（id 違い）への差し替えを変更ありと判定する', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setCreators([{ id: 8, name: 'WEB作者Y', roleId: 'author' }]));
    expect(result.current.creatorsModified).toBe(true);
  });

  it('同じ id / 名前 / ロールなら変更なしと判定する', async () => {
    const { result } = renderHook(() => useEditSocialMediaForm(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setCreators([{ id: 3, name: 'WEB作者Y', roleId: 'author' }]));
    expect(result.current.creatorsModified).toBe(false);
  });
});
