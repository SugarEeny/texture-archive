import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import {
  createMockBookmarkList,
  createMockBookmarkListDetail,
  createMockBookmarkListItem,
  createMockListContent
} from '../test-utils/mockBookmarkListDetail';

vi.mock('../services/api', () => ({
  api: {
    getBookmarkList: vi.fn(),
    removeBookmarkListItem: vi.fn(),
    reorderBookmarkListItems: vi.fn(),
    getContentPageUrl: (id: number, n: number) => `/api/contents/${id}/page/${n}`,
    getVideoFrameUrl: () => ''
  }
}));

import { api } from '../services/api';
import { ApiError } from '../services/apiFetch';
import { getClientId } from '../utils/clientId';
import {
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  type ServerEventSourceLike
} from '../utils/serverEventsStore';
import { useBookmarkListDetail } from './useBookmarkListDetail';
import {
  getBookmarkListsState,
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../utils/bookmarkListsStore';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

const detailOf = (id = 1) =>
  createMockBookmarkListDetail({
    id,
    itemCount: 3,
    contents: [createMockListContent(1, 'manga')],
    items: [1, 2, 3].map((n) => createMockBookmarkListItem({ bookmarkId: n, position: n - 1 }))
  });

const listRow = (itemCount: number) =>
  createMockBookmarkList({ name: 'a', itemCount, createdAt: '', updatedAt: '' });

const ids = (r: { current: ReturnType<typeof useBookmarkListDetail> }) =>
  r.current.entries.map((e) => e.id);

beforeEach(() => {
  vi.clearAllMocks();
  resetBookmarkListsStoreForTest();
  mocked.getBookmarkList.mockResolvedValue(detailOf());
  mocked.removeBookmarkListItem.mockResolvedValue({ itemCount: 2 });
  mocked.reorderBookmarkListItems.mockResolvedValue(undefined);
});

describe('useBookmarkListDetail', () => {
  it('取得して行を組む。取得前は loading', async () => {
    const { result } = renderHook(() => useBookmarkListDetail(1));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(ids(result)).toEqual([1, 2, 3]);
  });

  it('取得に失敗したら notFound', async () => {
    mocked.getBookmarkList.mockRejectedValue(new Error('404'));
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('notFound'));
  });

  it('不正な id は通信せず notFound', () => {
    const { result } = renderHook(() => useBookmarkListDetail(NaN));
    expect(result.current.status).toBe('notFound');
    expect(mocked.getBookmarkList).not.toHaveBeenCalled();
  });

  it('id が変わった直後は前のリストを出さず loading', async () => {
    const { result, rerender } = renderHook(({ id }) => useBookmarkListDetail(id), {
      initialProps: { id: 1 }
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mocked.getBookmarkList.mockReturnValue(new Promise(() => {}));
    rerender({ id: 2 });
    expect(result.current.status).toBe('loading');
    expect(result.current.entries).toEqual([]);
  });

  it('並べ替え: 先に反映して順序を送る', async () => {
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.moveItem(0, 2));
    expect(ids(result)).toEqual([2, 3, 1]);
    expect(mocked.reorderBookmarkListItems).toHaveBeenCalledWith(1, [2, 3, 1]);
  });

  it('並べ替えに失敗したら送る前の並びへ戻す', async () => {
    mocked.reorderBookmarkListItems.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.moveItem(0, 2));
    await waitFor(() => expect(ids(result)).toEqual([1, 2, 3]));
  });

  it('外す: 先に消して API を呼び、サイドバーの件数を合わせる', async () => {
    seedBookmarkListsForTest([listRow(3)]);
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.removeItem(2));
    expect(ids(result)).toEqual([1, 3]);
    expect(mocked.removeBookmarkListItem).toHaveBeenCalledWith(1, 2);
    await waitFor(() => expect(getBookmarkListsState()?.[0].itemCount).toBe(2));
  });

  it('外すのに失敗したら元の位置へ戻す', async () => {
    mocked.removeBookmarkListItem.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.removeItem(2));
    await waitFor(() => expect(ids(result)).toEqual([1, 2, 3]));
  });
});

describe('useBookmarkListDetail: 合図での取り直し（他人のリスト）', () => {
  class FakeSource implements ServerEventSourceLike {
    readyState = 0;
    close = vi.fn();
    private ls = new Map<string, Array<(ev: Event) => void>>();
    addEventListener(t: string, l: (ev: Event) => void): void {
      this.ls.set(t, [...(this.ls.get(t) ?? []), l]);
    }
    fire(origins: string[]): void {
      const ev = new MessageEvent('bookmarkLists', { data: JSON.stringify({ origins }) });
      for (const l of this.ls.get('bookmarkLists') ?? []) l(ev);
    }
  }
  let src: FakeSource;
  const othersDetail = () => ({ ...detailOf(), isOwner: false });

  beforeEach(() => {
    src = new FakeSource();
    setEventSourceFactoryForTest(() => src);
    enableServerEvents();
  });
  afterEach(() => resetServerEventsForTest());

  it('合図で詳細を取り直す', async () => {
    mocked.getBookmarkList.mockResolvedValue(othersDetail());
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mocked.getBookmarkList.mockResolvedValue({
      ...othersDetail(),
      items: [createMockBookmarkListItem({ bookmarkId: 1, position: 0 })]
    });
    act(() => src.fire(['other']));
    await waitFor(() => expect(ids(result)).toEqual([1]));
    expect(mocked.getBookmarkList).toHaveBeenCalledTimes(2);
  });

  it('取り直しが 404 なら shareEnded', async () => {
    mocked.getBookmarkList.mockResolvedValue(othersDetail());
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mocked.getBookmarkList.mockRejectedValue(new ApiError(404, 'x'));
    act(() => src.fire(['other']));
    await waitFor(() => expect(result.current.status).toBe('shareEnded'));
  });

  it('取り直しが 404 以外で失敗したら今の表示を残す', async () => {
    mocked.getBookmarkList.mockResolvedValue(othersDetail());
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mocked.getBookmarkList.mockRejectedValue(new ApiError(500, 'x'));
    act(() => src.fire(['other']));
    await waitFor(() => expect(mocked.getBookmarkList).toHaveBeenCalledTimes(2));
    expect(result.current.status).toBe('ready');
  });

  it('自分のタブ発だけの合図は無視する', async () => {
    mocked.getBookmarkList.mockResolvedValue(othersDetail());
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => src.fire([getClientId()]));
    await new Promise((r) => setTimeout(r, 0));
    expect(mocked.getBookmarkList).toHaveBeenCalledTimes(1);
  });

  it('自分のリストでは取り直さない', async () => {
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => src.fire(['other']));
    await new Promise((r) => setTimeout(r, 0));
    expect(mocked.getBookmarkList).toHaveBeenCalledTimes(1);
  });

  it('最初から 404 なら notFound のまま（共有終了にしない）', async () => {
    mocked.getBookmarkList.mockRejectedValue(new ApiError(404, 'x'));
    const { result } = renderHook(() => useBookmarkListDetail(1));
    await waitFor(() => expect(result.current.status).toBe('notFound'));
  });
});
