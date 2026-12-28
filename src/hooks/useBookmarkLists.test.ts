import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../services/api', () => ({
  api: { getBookmarkLists: vi.fn(), createBookmarkList: vi.fn() }
}));
vi.mock('../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { api } from '../services/api';
import { useBookmarkLists } from './useBookmarkLists';
import { resetBookmarkListsStoreForTest } from '../utils/bookmarkListsStore';
import type { BookmarkListDto } from '../types/bookmarkList';
import { createMockBookmarkList } from '../test-utils/mockBookmarkListDetail';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
const bl = (id: number): BookmarkListDto =>
  createMockBookmarkList({ id, name: `リスト${id}`, sortOrder: id });

beforeEach(() => {
  vi.clearAllMocks();
  resetBookmarkListsStoreForTest();
});

describe('useBookmarkLists', () => {
  it('マウントで取得し、取得前は isLoading', async () => {
    mocked.getBookmarkLists.mockResolvedValue([bl(1)]);
    const { result } = renderHook(() => useBookmarkLists());
    expect(result.current.isLoading).toBe(true);
    expect(result.current.bookmarkLists).toEqual([]);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.bookmarkLists).toHaveLength(1);
  });

  it('create すると一覧へ反映される', async () => {
    mocked.getBookmarkLists.mockResolvedValue([]);
    mocked.createBookmarkList.mockResolvedValue(bl(5));
    const { result } = renderHook(() => useBookmarkLists());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.create('新規');
    });
    expect(result.current.bookmarkLists.map((l) => l.id)).toEqual([5]);
  });
});
