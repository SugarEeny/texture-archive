import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useViewerBookmarks } from './useViewerBookmarks';
import type { ContentDetailBookmark } from '../../types/ui';

const mockAddBookmark = vi.fn();
const mockUpdateBookmark = vi.fn();
const mockDeleteBookmark = vi.fn();

vi.mock('../../services/api', () => ({
  api: {
    addBookmark: (...args: unknown[]) => mockAddBookmark(...args),
    updateBookmark: (...args: unknown[]) => mockUpdateBookmark(...args),
    deleteBookmark: (...args: unknown[]) => mockDeleteBookmark(...args)
  }
}));

function makeBm(id: number, page: number, comment: string | null = null): ContentDetailBookmark {
  return {
    id,
    fileIndex: 0,
    positionStart: page,
    positionEnd: null,
    comment,
    createdAt: new Date().toISOString()
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useViewerBookmarks', () => {
  describe('handleAdd', () => {
    it('API レスポンスを先頭に追加する', async () => {
      const initial = [makeBm(1, 5)];
      const newBm = makeBm(2, 3, 'テスト');
      mockAddBookmark.mockResolvedValue(newBm);

      const { result } = renderHook(() => useViewerBookmarks(10, initial));
      await act(() => result.current.handleAdd(3, 'テスト'));

      expect(result.current.bookmarks[0]).toEqual(newBm);
      expect(result.current.bookmarks).toHaveLength(2);
    });
  });

  describe('handleUpdate', () => {
    it('楽観的更新でコメントが変わる', async () => {
      const initial = [makeBm(1, 5, 'before')];
      mockUpdateBookmark.mockResolvedValue({ ...initial[0], comment: 'after' });

      const { result } = renderHook(() => useViewerBookmarks(10, initial));
      await act(() => result.current.handleUpdate(1, 'after'));

      expect(result.current.bookmarks[0].comment).toBe('after');
      expect(mockUpdateBookmark).toHaveBeenCalledWith(10, 1, 'after');
    });

    it('comment を null に更新できる', async () => {
      const initial = [makeBm(1, 5, 'before')];
      mockUpdateBookmark.mockResolvedValue({ ...initial[0], comment: null });

      const { result } = renderHook(() => useViewerBookmarks(10, initial));
      await act(() => result.current.handleUpdate(1, null));

      expect(result.current.bookmarks[0].comment).toBeNull();
    });

    it('API 失敗でも楽観的更新は維持される（再読込まで）', async () => {
      const initial = [makeBm(1, 5, 'before')];
      mockUpdateBookmark.mockRejectedValue(new Error('fail'));

      const { result } = renderHook(() => useViewerBookmarks(10, initial));
      await act(() => result.current.handleUpdate(1, 'after'));

      expect(result.current.bookmarks[0].comment).toBe('after');
    });
  });

  describe('handleDelete', () => {
    it('楽観的削除後に API を呼ぶ', async () => {
      const initial = [makeBm(1, 5), makeBm(2, 7)];
      mockDeleteBookmark.mockResolvedValue(undefined);

      const { result } = renderHook(() => useViewerBookmarks(10, initial));
      await act(() => result.current.handleDelete(1));

      expect(result.current.bookmarks).toHaveLength(1);
      expect(result.current.bookmarks[0].id).toBe(2);
    });
  });
});
