import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useComicInfo } from './useComicInfo';

vi.mock('../../services/api', () => ({
  api: {
    getContentComicInfo: vi.fn()
  }
}));

import { api } from '../../services/api';
const mockGet = vi.mocked(api.getContentComicInfo);

const COMIC_INFO = {
  direction: 'rtl' as const,
  pages: [
    { page: 1, type: 'FrontCover', doublePage: false },
    { page: 2, type: null, doublePage: true }
  ],
  toc: [{ page: 2, title: '第1話' }]
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useComicInfo', () => {
  it('取得できた ComicInfo を返す', async () => {
    mockGet.mockResolvedValue({ comicInfo: COMIC_INFO, reason: null });

    const { result } = renderHook(() => useComicInfo(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.comicInfo).toEqual(COMIC_INFO);
  });

  it('ComicInfo が無ければ null を返す（エラーにしない）', async () => {
    mockGet.mockResolvedValue({ comicInfo: null, reason: 'not-found' });

    const { result } = renderHook(() => useComicInfo(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.comicInfo).toBeNull();
    expect(result.current.reason).toBe('not-found');
  });

  // ComicInfo はあくまで補助情報なので、失敗してもビューアーは従来動作で開ける
  it('フェッチ失敗時も comicInfo は null で縮退する', async () => {
    mockGet.mockRejectedValue(new Error('Network error'));

    const { result } = renderHook(() => useComicInfo(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.comicInfo).toBeNull();
  });

  it('contentId が変わったら取り直す', async () => {
    mockGet.mockResolvedValue({ comicInfo: null, reason: 'not-found' });

    const { result, rerender } = renderHook(({ id }) => useComicInfo(id), {
      initialProps: { id: 1 }
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    mockGet.mockResolvedValue({ comicInfo: COMIC_INFO, reason: null });
    rerender({ id: 2 });
    await waitFor(() => expect(result.current.comicInfo).toEqual(COMIC_INFO));

    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(mockGet).toHaveBeenLastCalledWith(2);
  });
});
