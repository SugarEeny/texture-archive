import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useContentDetail } from './useContentDetail';

import type { ContentDetail } from '../types/ui';
const mockContent: ContentDetail = {
  id: 1,
  title: 'テスト',
  score: 80,
  releaseDate: null,
  releasedAt: null,
  path: null,
  label: null,
  externalId: null,
  url: null,
  thumbnailUrl: null,
  accessedAt: null,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
  contentTypeId: 'video',
  contentTypeName: '動画',
  maturityRatingId: 'all',
  maturityRatingLabel: '全年齢',
  platformName: '',
  platformType: 'other',
  publisherName: '',
  publisherId: null,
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

vi.mock('../services/api', () => ({
  api: {
    getContent: vi.fn()
  },
  registerPageVersion: vi.fn()
}));

import { api } from '../services/api';
const mockGetContent = vi.mocked(api.getContent);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useContentDetail', () => {
  it('id が undefined のとき fetch しない', () => {
    renderHook(() => useContentDetail(undefined));
    expect(mockGetContent).not.toHaveBeenCalled();
  });

  it('fetch 成功時に content をセットする', async () => {
    mockGetContent.mockResolvedValue(mockContent);

    const { result } = renderHook(() => useContentDetail(1));

    await waitFor(() => {
      expect(result.current.content).toEqual(mockContent);
    });
    expect(result.current.error).toBeNull();
  });

  it('fetch 中は isLoading が true', () => {
    mockGetContent.mockReturnValue(new Promise(() => {})); // never resolves

    const { result } = renderHook(() => useContentDetail(1));

    expect(result.current.isLoading).toBe(true);
    expect(result.current.content).toBeNull();
  });

  it('fetch 失敗時に error をセットする', async () => {
    mockGetContent.mockRejectedValue(new Error('ネットワークエラー'));

    const { result } = renderHook(() => useContentDetail(1));

    await waitFor(() => {
      expect(result.current.error).toBe('ネットワークエラー');
    });
    expect(result.current.content).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('id が変わると再フェッチする', async () => {
    const content2 = { ...mockContent, id: 2, title: '作品2' };
    mockGetContent.mockResolvedValueOnce(mockContent).mockResolvedValueOnce(content2);

    const { result, rerender } = renderHook(({ id }) => useContentDetail(id), {
      initialProps: { id: 1 as number | undefined }
    });

    await waitFor(() => {
      expect(result.current.content?.id).toBe(1);
    });

    rerender({ id: 2 });

    await waitFor(() => {
      expect(result.current.content?.id).toBe(2);
    });
    expect(mockGetContent).toHaveBeenCalledTimes(2);
  });
});

/**
 * id が切り替わった瞬間の契約。ビューアーは `/contents/:id/view` を 1 つのページで受けるため、
 * 前の作品の content が 1 レンダーでも漏れると、子の effect が「古い作品 + 新しい URL」で走る
 * （音楽ビューアーから戻るとキューが先頭に戻った実バグ）。
 */
describe('useContentDetail: id の切り替え', () => {
  it('id が変わった直後は前の作品の content を返さず isLoading になる', async () => {
    mockGetContent
      .mockResolvedValueOnce(mockContent)
      .mockReturnValueOnce(new Promise<ContentDetail>(() => {}));

    const { result, rerender } = renderHook(({ id }) => useContentDetail(id), {
      initialProps: { id: 1 as number | undefined }
    });
    await waitFor(() => expect(result.current.content?.id).toBe(1));

    rerender({ id: 2 });

    // 同じレンダーで null / true になること（effect 待ちでは遅い）
    expect(result.current.content).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(true);
  });

  it('古い id の応答が後から届いても新しい作品を上書きしない', async () => {
    const deferred = () => {
      let resolve: (c: ContentDetail) => void = () => {};
      const promise = new Promise<ContentDetail>((r) => {
        resolve = r;
      });
      return { promise, resolve };
    };
    const first = deferred();
    const second = deferred();
    mockGetContent.mockImplementation((id) => (id === 1 ? first.promise : second.promise));

    const { result, rerender } = renderHook(({ id }) => useContentDetail(id), {
      initialProps: { id: 1 as number | undefined }
    });
    rerender({ id: 2 });

    await act(async () => second.resolve({ ...mockContent, id: 2, title: '作品2' }));
    expect(result.current.content?.id).toBe(2);

    await act(async () => first.resolve(mockContent));
    expect(result.current.content?.id).toBe(2);
    expect(result.current.isLoading).toBe(false);
  });

  it('id が NaN（不正な URL）でも読み込み中のまま固まらずエラーを返す', async () => {
    mockGetContent.mockRejectedValue(new Error('見つかりません'));

    const { result } = renderHook(() => useContentDetail(Number('abc')));

    await waitFor(() => expect(result.current.error).toBe('見つかりません'));
    expect(result.current.isLoading).toBe(false);
  });

  // アップロードの完了で読み直す。読み直しの間も今の表示を残す（ページ全体をスピナーにしない）
  it('reloadKey が進むと同じ id でも取り直し、取り直しの間も今の content を返す', async () => {
    mockGetContent.mockResolvedValue({ ...mockContent, uploadState: 'uploading' });
    const { result, rerender } = renderHook(({ key }) => useContentDetail(1, key), {
      initialProps: { key: 0 }
    });
    await waitFor(() => expect(result.current.content?.uploadState).toBe('uploading'));

    mockGetContent.mockResolvedValue({ ...mockContent, uploadState: null });
    rerender({ key: 1 });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.content).not.toBeNull();
    await waitFor(() => expect(result.current.content?.uploadState).toBeNull());
    expect(mockGetContent).toHaveBeenCalledTimes(2);
  });
});
