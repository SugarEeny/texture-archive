import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { BookmarkListDto } from '../types/bookmarkList';

vi.mock('../services/api', () => ({
  api: {
    getBookmarkLists: vi.fn(),
    createBookmarkList: vi.fn(),
    getBookmarkListMemberships: vi.fn(),
    addBookmarkListItem: vi.fn(),
    removeBookmarkListItem: vi.fn()
  }
}));
vi.mock('../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { api } from '../services/api';
import { ApiError } from '../services/apiFetch';
import {
  getBookmarkListsState,
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../utils/bookmarkListsStore';
import { useBookmarkListMembership } from './useBookmarkListMembership';
import { createMockBookmarkList } from '../test-utils/mockBookmarkListDetail';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

function bl(id: number, itemCount = 0): BookmarkListDto {
  return createMockBookmarkList({ id, name: `リスト${id}`, sortOrder: id, itemCount });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetBookmarkListsStoreForTest();
  seedBookmarkListsForTest([bl(1, 3), bl(2, 5)]);
  mocked.getBookmarkListMemberships.mockResolvedValue([1]);
});

describe('useBookmarkListMembership', () => {
  it('enabled になると所属を取得する', async () => {
    const { result } = renderHook(() => useBookmarkListMembership(10, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mocked.getBookmarkListMemberships).toHaveBeenCalledWith(10);
    expect(result.current.memberIds.has(1)).toBe(true);
    expect(result.current.memberIds.has(2)).toBe(false);
  });

  it('enabled が false の間は取得しない', () => {
    renderHook(() => useBookmarkListMembership(10, false));
    expect(mocked.getBookmarkListMemberships).not.toHaveBeenCalled();
  });

  it('入っていないリストを選ぶと追加し、meta を渡して件数を同期する', async () => {
    mocked.addBookmarkListItem.mockResolvedValue({ itemCount: 6 });
    const meta = { excerpt: '抜粋', chapterTitle: '第1章' };
    const { result } = renderHook(() => useBookmarkListMembership(10, true, meta));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.toggle(2));
    expect(mocked.addBookmarkListItem).toHaveBeenCalledWith(2, 10, meta);
    expect(result.current.memberIds.has(2)).toBe(true);
    expect(getBookmarkListsState()?.find((l) => l.id === 2)?.itemCount).toBe(6);
  });

  it('入っているリストを選ぶと解除する', async () => {
    mocked.removeBookmarkListItem.mockResolvedValue({ itemCount: 2 });
    const { result } = renderHook(() => useBookmarkListMembership(10, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.toggle(1));
    expect(mocked.removeBookmarkListItem).toHaveBeenCalledWith(1, 10);
    expect(result.current.memberIds.has(1)).toBe(false);
    expect(getBookmarkListsState()?.find((l) => l.id === 1)?.itemCount).toBe(2);
  });

  it('追加に失敗したらチェックを戻してエラーを出す', async () => {
    mocked.addBookmarkListItem.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useBookmarkListMembership(10, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.toggle(2));
    expect(result.current.memberIds.has(2)).toBe(false);
    expect(result.current.error).toBe('ブックマークリストへの追加に失敗しました');
  });

  it('解除に失敗したらチェックを戻す', async () => {
    mocked.removeBookmarkListItem.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useBookmarkListMembership(10, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.toggle(1));
    expect(result.current.memberIds.has(1)).toBe(true);
    expect(result.current.error).toBe('ブックマークリストからの解除に失敗しました');
  });

  it('上限（1000 件）のリストへは通信せず上限エラーにする', async () => {
    seedBookmarkListsForTest([bl(1, 3), bl(2, 1000)]);
    const { result } = renderHook(() => useBookmarkListMembership(10, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.toggle(2));
    expect(mocked.addBookmarkListItem).not.toHaveBeenCalled();
    expect(result.current.error).toBe('1 つのリストに入れられるのは 1000 件までです');
    expect(result.current.memberIds.has(2)).toBe(false);
  });

  it('手元の件数が古くてもサーバーが上限を返したら上限の文言を出し、件数を上限にそろえる', async () => {
    mocked.addBookmarkListItem.mockRejectedValue(
      new ApiError(400, '上限', { code: 'bookmark_list_full' })
    );
    const { result } = renderHook(() => useBookmarkListMembership(10, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.toggle(2));
    expect(result.current.error).toBe('1 つのリストに入れられるのは 1000 件までです');
    expect(result.current.memberIds.has(2)).toBe(false);
    // 次からは送る前に止まる
    expect(getBookmarkListsState()?.find((l) => l.id === 2)?.itemCount).toBe(1000);
  });

  it('createAndAdd は作成してそのまま追加する', async () => {
    mocked.createBookmarkList.mockResolvedValue(bl(3, 0));
    mocked.addBookmarkListItem.mockResolvedValue({ itemCount: 1 });
    const { result } = renderHook(() => useBookmarkListMembership(10, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    let ok = false;
    await act(async () => {
      ok = await result.current.createAndAdd('新しい');
    });
    expect(ok).toBe(true);
    expect(mocked.createBookmarkList).toHaveBeenCalledWith('新しい', 'bookmark');
    expect(mocked.addBookmarkListItem).toHaveBeenCalledWith(3, 10, undefined);
    expect(result.current.memberIds.has(3)).toBe(true);
    expect(getBookmarkListsState()?.find((l) => l.id === 3)?.itemCount).toBe(1);
  });

  it('作成に失敗したら false とエラー', async () => {
    mocked.createBookmarkList.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useBookmarkListMembership(10, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    let ok = true;
    await act(async () => {
      ok = await result.current.createAndAdd('新しい');
    });
    expect(ok).toBe(false);
    expect(result.current.error).toBe('ブックマークリストの作成に失敗しました');
  });

  it('所属の取得に失敗したらエラー', async () => {
    mocked.getBookmarkListMemberships.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useBookmarkListMembership(10, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('所属リストの取得に失敗しました');
  });
});
