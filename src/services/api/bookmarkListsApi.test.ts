import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../apiFetch')>()),
  apiFetch: vi.fn()
}));

import { apiFetch } from '../apiFetch';
import { bookmarkListsApi } from './bookmarkListsApi';

const mockApiFetch = vi.mocked(apiFetch);

function res(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 500, json: async () => body } as Response;
}

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue(res({}));
});

const call = () => {
  const [url, init] = mockApiFetch.mock.calls[0];
  return { url: String(url), init: init as RequestInit | undefined };
};

describe('bookmarkListsApi', () => {
  it('作成は icon が無ければ name だけ送る', async () => {
    await bookmarkListsApi.createBookmarkList('あ');
    expect(call().url).toBe('/api/bookmark-lists');
    expect(call().init?.method).toBe('POST');
    expect(call().init?.body).toBe('{"name":"あ"}');
  });

  it('作成は isShared を指定したときだけ送る', async () => {
    await bookmarkListsApi.createBookmarkList('あ', 'bookmark', true);
    expect(call().init?.body).toBe('{"name":"あ","icon":"bookmark","isShared":true}');
  });

  it('更新は PATCH、並べ替えは PUT /order に ids', async () => {
    await bookmarkListsApi.updateBookmarkList(3, { name: 'x' });
    expect(call().url).toBe('/api/bookmark-lists/3');
    expect(call().init?.method).toBe('PATCH');
    mockApiFetch.mockClear();
    await bookmarkListsApi.reorderBookmarkLists([2, 1]);
    expect(call().url).toBe('/api/bookmark-lists/order');
    expect(call().init?.body).toBe('{"ids":[2,1]}');
  });

  it('所属の逆引きは listIds を配列で返す', async () => {
    mockApiFetch.mockResolvedValue(res({ listIds: [1, 4] }));
    expect(await bookmarkListsApi.getBookmarkListMemberships(9)).toEqual([1, 4]);
    expect(call().url).toBe('/api/bookmark-lists/memberships/9');
  });

  it('項目の追加は PUT・解除は DELETE（冪等。トグルにしない）', async () => {
    await bookmarkListsApi.addBookmarkListItem(2, 5);
    expect(call().url).toBe('/api/bookmark-lists/2/items/5');
    expect(call().init?.method).toBe('PUT');
    mockApiFetch.mockClear();
    await bookmarkListsApi.removeBookmarkListItem(2, 5);
    expect(call().init?.method).toBe('DELETE');
  });

  it('項目の並べ替えは PUT /reorder に bookmarkIds', async () => {
    await bookmarkListsApi.reorderBookmarkListItems(2, [7, 6]);
    expect(call().url).toBe('/api/bookmark-lists/2/reorder');
    expect(call().init?.body).toBe('{"bookmarkIds":[7,6]}');
  });

  it('項目の追加に失敗したら本文の印（code）を ApiError に載せる', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: '上限', code: 'bookmark_list_full' })
    } as Response);
    await expect(bookmarkListsApi.addBookmarkListItem(2, 5)).rejects.toMatchObject({
      status: 400,
      detail: { code: 'bookmark_list_full' }
    });
  });

  it('失敗レスポンスは例外にする', async () => {
    mockApiFetch.mockResolvedValue(res({}, false));
    await expect(bookmarkListsApi.getBookmarkLists()).rejects.toThrow();
    await expect(bookmarkListsApi.deleteBookmarkList(1)).rejects.toThrow();
  });

  it('抜粋の同期は PUT /excerpts に contentId と items', async () => {
    mockApiFetch.mockResolvedValue(res({ updated: 1 }));
    const items = [{ bookmarkId: 3, excerpt: 'あ', chapterTitle: null }];
    expect(await bookmarkListsApi.syncBookmarkListExcerpts(9, items)).toEqual({ updated: 1 });
    expect(call().url).toBe('/api/bookmark-lists/excerpts');
    expect(call().init?.method).toBe('PUT');
    expect(call().init?.body).toBe(JSON.stringify({ contentId: 9, items }));
  });
});
