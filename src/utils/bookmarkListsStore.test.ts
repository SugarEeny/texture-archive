import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { BookmarkListDto } from '../types/bookmarkList';

vi.mock('../services/api', () => ({
  api: {
    getBookmarkLists: vi.fn(),
    createBookmarkList: vi.fn(),
    updateBookmarkList: vi.fn(),
    deleteBookmarkList: vi.fn(),
    reorderBookmarkLists: vi.fn()
  }
}));

vi.mock('./logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { api } from '../services/api';
import {
  subscribeBookmarkLists,
  getBookmarkListsState,
  ensureBookmarkListsLoaded,
  refreshBookmarkLists,
  createBookmarkList,
  updateBookmarkList,
  deleteBookmarkList,
  reorderBookmarkLists,
  syncBookmarkListItemCount,
  invalidateBookmarkLists,
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from './bookmarkListsStore';
import { createMockBookmarkList } from '../test-utils/mockBookmarkListDetail';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

function bl(id: number, over: Partial<BookmarkListDto> = {}): BookmarkListDto {
  return createMockBookmarkList({
    id,
    name: `リスト${id}`,
    sortOrder: id,
    createdAt: `2026-12-0${id}T00:00:00.000Z`,
    updatedAt: '2026-12-10T00:00:00.000Z',
    ...over
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetBookmarkListsStoreForTest();
});

describe('取得', () => {
  it('取得前は null、取得後は配列（0件と未取得を区別する）', async () => {
    expect(getBookmarkListsState()).toBeNull();
    mocked.getBookmarkLists.mockResolvedValue([]);
    await ensureBookmarkListsLoaded();
    expect(getBookmarkListsState()).toEqual([]);
  });

  it('同時に呼んでも通信は1回だけ', async () => {
    mocked.getBookmarkLists.mockResolvedValue([bl(1)]);
    await Promise.all([ensureBookmarkListsLoaded(), ensureBookmarkListsLoaded()]);
    expect(mocked.getBookmarkLists).toHaveBeenCalledTimes(1);
  });

  it('失敗したら null のまま、次の呼び出しで再試行する', async () => {
    mocked.getBookmarkLists.mockRejectedValueOnce(new Error('boom'));
    await ensureBookmarkListsLoaded();
    expect(getBookmarkListsState()).toBeNull();
    mocked.getBookmarkLists.mockResolvedValue([bl(1)]);
    await ensureBookmarkListsLoaded();
    expect(getBookmarkListsState()).toHaveLength(1);
  });

  it('購読者へ通知する', async () => {
    const listener = vi.fn();
    subscribeBookmarkLists(listener);
    mocked.getBookmarkLists.mockResolvedValue([]);
    await ensureBookmarkListsLoaded();
    expect(listener).toHaveBeenCalled();
  });
});

describe('作成', () => {
  it('作成は isShared を API へ渡す', async () => {
    mocked.createBookmarkList.mockResolvedValue(createMockBookmarkList({ id: 5, isShared: true }));
    await createBookmarkList('共有', 'bookmark', true);
    expect(mocked.createBookmarkList).toHaveBeenCalledWith('共有', 'bookmark', true);
  });

  // id はサーバー採番。仮 id で挿すと直後の項目追加が存在しないリストを指す
  it('楽観挿入せず、成功後に返ってきた行を足す', async () => {
    seedBookmarkListsForTest([]);
    let resolve!: (v: BookmarkListDto) => void;
    mocked.createBookmarkList.mockReturnValue(
      new Promise<BookmarkListDto>((r) => {
        resolve = r;
      })
    );
    const promise = createBookmarkList('新規');
    expect(getBookmarkListsState()).toEqual([]);
    resolve(bl(7));
    await promise;
    expect(getBookmarkListsState()).toHaveLength(1);
  });

  it('失敗したら null を返し一覧は変わらない', async () => {
    seedBookmarkListsForTest([]);
    mocked.createBookmarkList.mockRejectedValue(new Error('boom'));
    expect(await createBookmarkList('新規')).toBeNull();
    expect(getBookmarkListsState()).toEqual([]);
  });
});

describe('更新・削除・並べ替えの楽観更新', () => {
  it('更新はすぐ反映され、失敗したら元へ戻る', async () => {
    seedBookmarkListsForTest([bl(1, { name: '元' })]);
    mocked.updateBookmarkList.mockRejectedValue(new Error('boom'));
    const promise = updateBookmarkList(1, { name: '改名' });
    expect(getBookmarkListsState()![0].name).toBe('改名');
    expect(await promise).toBe(false);
    expect(getBookmarkListsState()![0].name).toBe('元');
  });

  it('削除はすぐ消え、失敗したら戻る', async () => {
    seedBookmarkListsForTest([bl(1), bl(2)]);
    mocked.deleteBookmarkList.mockRejectedValue(new Error('boom'));
    const promise = deleteBookmarkList(1);
    expect(getBookmarkListsState()).toHaveLength(1);
    expect(await promise).toBe(false);
    expect(getBookmarkListsState()!.map((l) => l.id)).toEqual([1, 2]);
  });

  it('未取得なら何もしない', async () => {
    expect(await updateBookmarkList(1, { name: 'x' })).toBe(false);
    expect(mocked.updateBookmarkList).not.toHaveBeenCalled();
  });

  it('並べ替えはすぐ反映され、失敗したら元の並びへ戻る', async () => {
    seedBookmarkListsForTest([bl(1), bl(2), bl(3)]);
    mocked.reorderBookmarkLists.mockRejectedValue(new Error('boom'));
    const promise = reorderBookmarkLists([3, 1, 2]);
    expect(getBookmarkListsState()!.map((l) => l.id)).toEqual([3, 1, 2]);
    await promise;
    expect(getBookmarkListsState()!.map((l) => l.id)).toEqual([1, 2, 3]);
  });
});

describe('件数の同期と無効化', () => {
  it('詳細で足し引きした件数を反映する。未取得なら通知もしない', () => {
    const listener = vi.fn();
    subscribeBookmarkLists(listener);
    syncBookmarkListItemCount(1, 5);
    expect(listener).not.toHaveBeenCalled();
    seedBookmarkListsForTest([bl(1)]);
    syncBookmarkListItemCount(1, 5);
    expect(getBookmarkListsState()![0].itemCount).toBe(5);
  });

  // ログアウトはリロードを伴わない。残すと別ユーザーに前ユーザーのリストが見える
  it('invalidate で未取得へ戻し、再取得できる', async () => {
    seedBookmarkListsForTest([bl(1)]);
    invalidateBookmarkLists();
    expect(getBookmarkListsState()).toBeNull();
    mocked.getBookmarkLists.mockResolvedValue([bl(2)]);
    await ensureBookmarkListsLoaded();
    expect(getBookmarkListsState()!.map((l) => l.id)).toEqual([2]);
  });
});

describe('refreshBookmarkLists', () => {
  it('未取得なら通信しない', async () => {
    await refreshBookmarkLists();
    expect(mocked.getBookmarkLists).not.toHaveBeenCalled();
    expect(getBookmarkListsState()).toBeNull();
  });

  it('取得済みなら取り直して差し替え、購読者へ通知する', async () => {
    seedBookmarkListsForTest([bl(1)]);
    mocked.getBookmarkLists.mockResolvedValue([bl(1), bl(2)]);
    const l = vi.fn();
    subscribeBookmarkLists(l);
    await refreshBookmarkLists();
    expect(getBookmarkListsState()?.map((x) => x.id)).toEqual([1, 2]);
    expect(l).toHaveBeenCalled();
  });

  it('取得中は重ねない', async () => {
    seedBookmarkListsForTest([bl(1)]);
    mocked.getBookmarkLists.mockResolvedValue([bl(1)]);
    await Promise.all([refreshBookmarkLists(), refreshBookmarkLists()]);
    expect(mocked.getBookmarkLists).toHaveBeenCalledTimes(1);
  });

  it('失敗しても既存の一覧は残す', async () => {
    seedBookmarkListsForTest([bl(1)]);
    mocked.getBookmarkLists.mockRejectedValue(new Error('x'));
    await refreshBookmarkLists();
    expect(getBookmarkListsState()?.map((x) => x.id)).toEqual([1]);
  });
});
