import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useContentListMembership } from './useContentListMembership';
import { resetContentListsStoreForTest, seedContentListsForTest } from '../utils/contentListsStore';
import { api } from '../services/api';
import type { ContentListMeta, ContentListsResponse } from '../services/api';

vi.mock('../services/api', () => ({
  api: {
    getContentLists: vi.fn(),
    setContentListItem: vi.fn(),
    setContentListItems: vi.fn()
  }
}));

const mockApi = vi.mocked(api);

function meta(over: Partial<ContentListMeta> & { id: number }): ContentListMeta {
  return {
    name: `リスト${over.id}`,
    icon: 'list-filter',
    isShared: false,
    isSystem: false,
    isOwner: true,
    ownerName: 'me',
    itemCount: 0,
    ...over
  };
}

const RESPONSE: ContentListsResponse = {
  lists: [meta({ id: 1, name: 'お気に入り', isSystem: true, itemCount: 1 }), meta({ id: 2 })],
  items: [{ listId: 1, contentId: 10, addedAt: '2024-01-01T00:00:00.000Z' }]
};

beforeEach(() => {
  vi.clearAllMocks();
  resetContentListsStoreForTest();
  mockApi.setContentListItem.mockResolvedValue(undefined);
});

describe('useContentListMembership', () => {
  // カード1枚ごとに取得を叩かせない設計の回帰。壊すと仮想リストのスクロールで通信が走る
  it('マウントしても取得を発火しない', () => {
    renderHook(() => useContentListMembership(10));
    expect(mockApi.getContentLists).not.toHaveBeenCalled();
  });

  it('未取得なら isLoaded=false で空の所属を返す', () => {
    const { result } = renderHook(() => useContentListMembership(10));

    expect(result.current.isLoaded).toBe(false);
    expect(result.current.isFavorite).toBe(false);
    expect(result.current.listIds.size).toBe(0);
  });

  it('未取得のときは毎回同じ参照を返す（無駄な再レンダーを防ぐ）', () => {
    const { result, rerender } = renderHook(() => useContentListMembership(10));
    const first = result.current.listIds;
    rerender();
    expect(result.current.listIds).toBe(first);
  });

  it('取得済みなら所属リストとお気に入り状態を返す', () => {
    seedContentListsForTest(RESPONSE);
    const { result } = renderHook(() => useContentListMembership(10));

    expect(result.current.isLoaded).toBe(true);
    expect(result.current.isFavorite).toBe(true);
    expect([...result.current.listIds.keys()]).toEqual([1]);
  });

  it('入っていない作品は isFavorite=false', () => {
    seedContentListsForTest(RESPONSE);
    const { result } = renderHook(() => useContentListMembership(99));
    expect(result.current.isFavorite).toBe(false);
  });

  it('toggleFavorite でお気に入りリストに入る', () => {
    seedContentListsForTest(RESPONSE);
    const { result } = renderHook(() => useContentListMembership(99));

    act(() => {
      result.current.toggleFavorite(true);
    });

    expect(result.current.isFavorite).toBe(true);
    expect(mockApi.setContentListItem).toHaveBeenCalledWith(1, 99, true);
  });

  it('toggle で任意のリストに入る', () => {
    seedContentListsForTest(RESPONSE);
    const { result } = renderHook(() => useContentListMembership(10));

    act(() => {
      result.current.toggle(2, true);
    });

    expect(result.current.listIds.has(2)).toBe(true);
    expect(mockApi.setContentListItem).toHaveBeenCalledWith(2, 10, true);
  });

  it('ストアの変化を購読して再レンダーする', () => {
    const { result } = renderHook(() => useContentListMembership(10));
    expect(result.current.isFavorite).toBe(false);

    act(() => {
      seedContentListsForTest(RESPONSE);
    });

    expect(result.current.isFavorite).toBe(true);
  });
});
