import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoBookmarks } from './useVideoBookmarks';
import type { ContentDetailBookmark } from '../../types/ui';

const mockAddBookmark = vi.fn();
const mockAddTrackBookmark = vi.fn();
const mockUpdateBookmark = vi.fn();
const mockDeleteBookmark = vi.fn();

vi.mock('../../services/api', () => ({
  api: {
    addBookmark: (...args: unknown[]) => mockAddBookmark(...args),
    addTrackBookmark: (...args: unknown[]) => mockAddTrackBookmark(...args),
    updateBookmark: (...args: unknown[]) => mockUpdateBookmark(...args),
    deleteBookmark: (...args: unknown[]) => mockDeleteBookmark(...args)
  }
}));

function makeBm(id: number, start: number, end: number | null = null): ContentDetailBookmark {
  return {
    id,
    fileIndex: 0,
    positionStart: start,
    positionEnd: end,
    comment: null,
    createdAt: new Date().toISOString()
  };
}

beforeEach(() => vi.clearAllMocks());

describe('useVideoBookmarks', () => {
  it('初期一覧は positionStart 昇順で返す', () => {
    const { result } = renderHook(() => useVideoBookmarks(10, [makeBm(1, 5000), makeBm(2, 1000)]));
    expect(result.current.bookmarks.map((b) => b.id)).toEqual([2, 1]);
  });

  it('点ブックマーク追加後も昇順を維持', async () => {
    const initial = [makeBm(1, 1000), makeBm(2, 9000)];
    mockAddBookmark.mockResolvedValue(makeBm(3, 5000));
    const { result } = renderHook(() => useVideoBookmarks(10, initial));
    await act(() => result.current.handleAdd(5000, 'mid', undefined, undefined));
    expect(result.current.bookmarks.map((b) => b.id)).toEqual([1, 3, 2]);
    expect(mockAddBookmark).toHaveBeenCalledWith(10, 5000, 'mid', undefined, undefined);
  });

  it('範囲ブックマークは positionEnd を渡して保存', async () => {
    mockAddBookmark.mockResolvedValue(makeBm(3, 2000, 8000));
    const { result } = renderHook(() => useVideoBookmarks(10, []));
    await act(() => result.current.handleAdd(2000, undefined, 8000, undefined));
    expect(mockAddBookmark).toHaveBeenCalledWith(10, 2000, undefined, 8000, undefined);
    expect(result.current.bookmarks[0].positionEnd).toBe(8000);
  });

  it('fileIndex を渡すと api.addBookmark に転送される', async () => {
    mockAddBookmark.mockResolvedValue({ ...makeBm(1, 3000), fileIndex: 2 });
    const { result } = renderHook(() => useVideoBookmarks(10, []));
    await act(() => result.current.handleAdd(3000, 'note', undefined, 2));
    expect(mockAddBookmark).toHaveBeenCalledWith(10, 3000, 'note', undefined, 2);
    expect(result.current.bookmarks[0].fileIndex).toBe(2);
  });

  it('コメントを楽観的更新する', async () => {
    mockUpdateBookmark.mockResolvedValue(undefined);
    const { result } = renderHook(() => useVideoBookmarks(10, [makeBm(1, 1000)]));
    await act(() => result.current.handleUpdate(1, 'memo'));
    expect(result.current.bookmarks[0].comment).toBe('memo');
    expect(mockUpdateBookmark).toHaveBeenCalledWith(10, 1, 'memo');
  });

  it('楽観的に削除する', async () => {
    mockDeleteBookmark.mockResolvedValue(undefined);
    const { result } = renderHook(() => useVideoBookmarks(10, [makeBm(1, 1000), makeBm(2, 2000)]));
    await act(() => result.current.handleDelete(1));
    expect(result.current.bookmarks.map((b) => b.id)).toEqual([2]);
  });
});

describe('useVideoBookmarks: handleAddTrack', () => {
  const trackBm = (id: number): ContentDetailBookmark => ({
    ...makeBm(id, 0),
    fileIndex: 2,
    kind: 'file'
  });

  it('api.addTrackBookmark を fileIndex 付きで呼び、一覧に足す', async () => {
    mockAddTrackBookmark.mockResolvedValue(trackBm(7));
    const { result } = renderHook(() => useVideoBookmarks(10, []));

    await act(() => result.current.handleAddTrack(2));

    expect(mockAddTrackBookmark).toHaveBeenCalledWith(10, 2);
    expect(result.current.bookmarks.map((b) => b.id)).toEqual([7]);
  });

  it('サーバーが既存行を返したとき（同じ id）は一覧に重複を足さない', async () => {
    mockAddTrackBookmark.mockResolvedValue(trackBm(7));
    const { result } = renderHook(() => useVideoBookmarks(10, [trackBm(7)]));

    await act(() => result.current.handleAddTrack(2));

    expect(result.current.bookmarks.map((b) => b.id)).toEqual([7]);
  });
});
