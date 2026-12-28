import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getContentListsState,
  ensureContentListsLoaded,
  toggleListItem,
  setListItems,
  createContentList,
  renameContentList,
  removeContentList,
  invalidateContentLists,
  resetContentListsStoreForTest,
  seedContentListsForTest,
  subscribeContentLists
} from './contentListsStore';
import { api } from '../services/api';
import type { ContentListMeta, ContentListsResponse } from '../services/api';
import { setCache, isStale, clearAllCache } from '../hooks/useContentsCache';

vi.mock('../services/api', () => ({
  api: {
    getContentLists: vi.fn(),
    createContentList: vi.fn(),
    updateContentList: vi.fn(),
    deleteContentList: vi.fn(),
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
  mockApi.getContentLists.mockResolvedValue(RESPONSE);
});

describe('ensureContentListsLoaded', () => {
  it('未取得なら取得して state を埋める', async () => {
    expect(getContentListsState()).toBeNull();

    await ensureContentListsLoaded();

    expect(getContentListsState()?.lists).toHaveLength(2);
    expect(mockApi.getContentLists).toHaveBeenCalledTimes(1);
  });

  it('取得済みなら通信しない', async () => {
    await ensureContentListsLoaded();
    await ensureContentListsLoaded();
    expect(mockApi.getContentLists).toHaveBeenCalledTimes(1);
  });

  // カード・サイドバー・詳細が同時にマウントされても1回で済ませる
  it('同時呼び出しは1回の通信にまとめる（in-flight dedup）', async () => {
    await Promise.all([
      ensureContentListsLoaded(),
      ensureContentListsLoaded(),
      ensureContentListsLoaded()
    ]);
    expect(mockApi.getContentLists).toHaveBeenCalledTimes(1);
  });

  it('失敗したらキャッシュを残さず次回に再取得する', async () => {
    mockApi.getContentLists.mockRejectedValueOnce(new Error('boom'));

    await ensureContentListsLoaded();
    expect(getContentListsState()).toBeNull();

    await ensureContentListsLoaded();
    expect(mockApi.getContentLists).toHaveBeenCalledTimes(2);
    expect(getContentListsState()?.lists).toHaveLength(2);
  });

  it('invalidate 後は取り直す', async () => {
    await ensureContentListsLoaded();
    invalidateContentLists();
    expect(getContentListsState()).toBeNull();

    await ensureContentListsLoaded();
    expect(mockApi.getContentLists).toHaveBeenCalledTimes(2);
  });
});

describe('toggleListItem', () => {
  beforeEach(() => {
    seedContentListsForTest(RESPONSE);
  });

  // 星の反応が1マイクロタスク遅れないこと（await を挟まず同期で反映する）
  it('通信を待たずに画面へ反映する（楽観更新）', () => {
    let resolveApi = (): void => {};
    mockApi.setContentListItem.mockReturnValue(
      new Promise<void>((r) => {
        resolveApi = r;
      })
    );

    void toggleListItem(2, 10, true);

    expect(getContentListsState()?.membership.get(10)?.has(2)).toBe(true);
    resolveApi();
  });

  it('購読者に通知する', async () => {
    const listener = vi.fn();
    subscribeContentLists(listener);
    mockApi.setContentListItem.mockResolvedValue(undefined);

    await toggleListItem(2, 10, true);

    expect(listener).toHaveBeenCalled();
  });

  it('失敗したら巻き戻す', async () => {
    mockApi.setContentListItem.mockRejectedValue(new Error('boom'));

    const ok = await toggleListItem(2, 10, true);

    expect(ok).toBe(false);
    expect(getContentListsState()?.membership.get(10)?.has(2)).toBe(false);
  });

  it('解除も楽観更新され、失敗したら戻る', async () => {
    mockApi.setContentListItem.mockRejectedValue(new Error('boom'));

    await toggleListItem(1, 10, false);

    expect(getContentListsState()?.membership.get(10)?.has(1)).toBe(true);
  });
});

describe('setListItems', () => {
  beforeEach(() => {
    seedContentListsForTest(RESPONSE);
  });

  it('複数件を楽観更新する', async () => {
    mockApi.setContentListItems.mockResolvedValue({ itemCount: 2 });

    await setListItems(2, [10, 11], true);

    expect(getContentListsState()?.membership.get(10)?.has(2)).toBe(true);
    expect(getContentListsState()?.membership.get(11)?.has(2)).toBe(true);
  });

  it('失敗したら巻き戻す', async () => {
    mockApi.setContentListItems.mockRejectedValue(new Error('boom'));

    const ok = await setListItems(2, [10, 11], true);

    expect(ok).toBe(false);
    expect(getContentListsState()?.membership.get(11)).toBeUndefined();
  });
});

// マイリストページは専用ページではなく `/contents?list=<id>` の一覧そのもの。
// 所属を更新しても一覧キャッシュを stale にしないと、リロードするまで
// 追加した作品が出ない（docs/lessons.md「一覧キャッシュは書き込みの両方向で無効化する」）
describe('一覧キャッシュの無効化', () => {
  beforeEach(() => {
    clearAllCache();
    seedContentListsForTest(RESPONSE);
  });

  it('項目の更新が成功したら一覧キャッシュを stale にする', async () => {
    setCache('一覧のキー', { items: [], page: 1, totalPages: 1 });
    mockApi.setContentListItem.mockResolvedValue(undefined);

    await toggleListItem(2, 10, true);

    expect(isStale('一覧のキー')).toBe(true);
  });

  it('一括操作でも stale にする', async () => {
    setCache('一覧のキー', { items: [], page: 1, totalPages: 1 });
    mockApi.setContentListItems.mockResolvedValue({ itemCount: 2 });

    await setListItems(2, [10, 11], true);

    expect(isStale('一覧のキー')).toBe(true);
  });

  // 失敗時はストア側で巻き戻し済みなので、一覧の中身は古くなっていない
  it('通信が失敗したら stale にしない', async () => {
    setCache('一覧のキー', { items: [], page: 1, totalPages: 1 });
    mockApi.setContentListItem.mockRejectedValue(new Error('boom'));

    await toggleListItem(2, 10, true);

    expect(isStale('一覧のキー')).toBe(false);
  });
});

describe('リストの CRUD', () => {
  beforeEach(() => {
    seedContentListsForTest(RESPONSE);
  });

  // id がサーバー採番なので、作成だけは楽観挿入せず結果を待つ
  it('作成はサーバーが返した id で state に入る', async () => {
    mockApi.createContentList.mockResolvedValue(meta({ id: 9, name: '新規' }));

    const created = await createContentList('新規');

    expect(created?.id).toBe(9);
    expect(getContentListsState()?.lists.map((l) => l.id)).toEqual([1, 2, 9]);
  });

  it('作成に失敗したら state を変えず null を返す', async () => {
    mockApi.createContentList.mockRejectedValue(new Error('boom'));

    const created = await createContentList('失敗');

    expect(created).toBeNull();
    expect(getContentListsState()?.lists).toHaveLength(2);
  });

  it('リネームは楽観更新され、失敗したら戻る', async () => {
    mockApi.updateContentList.mockRejectedValue(new Error('boom'));

    await renameContentList(2, { name: '改名' });

    expect(getContentListsState()?.lists.find((l) => l.id === 2)?.name).toBe('リスト2');
  });

  it('削除は楽観更新され、所属も掃除される', async () => {
    mockApi.deleteContentList.mockResolvedValue(undefined);

    await removeContentList(1);

    expect(getContentListsState()?.lists.map((l) => l.id)).toEqual([2]);
    expect(getContentListsState()?.membership.get(10)).toBeUndefined();
  });

  it('削除に失敗したら巻き戻す', async () => {
    mockApi.deleteContentList.mockRejectedValue(new Error('boom'));

    await removeContentList(1);

    expect(getContentListsState()?.lists.map((l) => l.id)).toEqual([1, 2]);
    expect(getContentListsState()?.membership.get(10)?.has(1)).toBe(true);
  });

  // 連打・複数タブを前提にした設計なので、失敗した操作の待ち時間中に成功した
  // 別の操作まで巻き戻してはいけない（スナップショット差し戻しだとそうなる）
  it('項目追加の失敗は、その間に成功した別リストの操作を巻き戻さない', async () => {
    let rejectFirst = (): void => {};
    mockApi.setContentListItem
      .mockImplementationOnce(
        () =>
          new Promise<void>((_, rej) => {
            rejectFirst = () => rej(new Error('boom'));
          })
      )
      .mockResolvedValue(undefined);

    const failing = toggleListItem(2, 10, true);
    await toggleListItem(1, 11, true); // 待っている間に別リストへ成功
    rejectFirst();
    await failing;

    expect(getContentListsState()?.membership.get(10)?.has(2)).toBe(false); // 失敗分は戻る
    expect(getContentListsState()?.membership.get(11)?.has(1)).toBe(true); // 成功分は残る
  });

  it('削除の巻き戻しでリストが元の位置に戻る（お気に入りが末尾に落ちない）', async () => {
    mockApi.deleteContentList.mockRejectedValue(new Error('boom'));

    await removeContentList(1);

    expect(getContentListsState()?.lists.map((l) => l.id)).toEqual([1, 2]);
    expect(getContentListsState()?.membership.get(10)?.has(1)).toBe(true);
  });
});
