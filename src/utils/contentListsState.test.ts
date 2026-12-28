import { describe, it, expect } from 'vitest';
import {
  toContentListsState,
  withItemToggled,
  withItemsToggled,
  withListUpserted,
  withListRemoved,
  getFavoritesListId,
  EMPTY_CONTENT_LISTS_STATE
} from './contentListsState';
import type { ContentListMeta, ContentListsResponse } from '../services/api';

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
  lists: [meta({ id: 1, name: 'お気に入り', isSystem: true, itemCount: 2 }), meta({ id: 2 })],
  items: [
    { listId: 1, contentId: 10, addedAt: '2024-01-01T00:00:00.000Z' },
    { listId: 1, contentId: 11, addedAt: '2024-02-01T00:00:00.000Z' }
  ]
};

describe('toContentListsState', () => {
  it('items を contentId → (listId → 追加時刻) に畳む', () => {
    const state = toContentListsState(RESPONSE);

    expect(state.lists).toHaveLength(2);
    expect(state.membership.get(10)?.get(1)).toBe(Date.parse('2024-01-01T00:00:00.000Z'));
    expect(state.membership.get(11)?.get(1)).toBe(Date.parse('2024-02-01T00:00:00.000Z'));
    expect(state.membership.get(99)).toBeUndefined();
  });

  it('1つの作品が複数リストに入っていても両方保持する', () => {
    const state = toContentListsState({
      lists: [meta({ id: 1 }), meta({ id: 2 })],
      items: [
        { listId: 1, contentId: 10, addedAt: '2024-01-01T00:00:00.000Z' },
        { listId: 2, contentId: 10, addedAt: '2024-01-02T00:00:00.000Z' }
      ]
    });

    expect([...(state.membership.get(10)?.keys() ?? [])].sort()).toEqual([1, 2]);
  });
});

describe('getFavoritesListId', () => {
  it('isSystem のリストの id を返す', () => {
    expect(getFavoritesListId(toContentListsState(RESPONSE))).toBe(1);
  });

  it('システムリストが無ければ null', () => {
    expect(getFavoritesListId(EMPTY_CONTENT_LISTS_STATE)).toBeNull();
  });
});

describe('withItemToggled', () => {
  it('追加すると membership と itemCount が増える', () => {
    const next = withItemToggled(toContentListsState(RESPONSE), 2, 10, true);

    expect(next.membership.get(10)?.has(2)).toBe(true);
    expect(next.lists.find((l) => l.id === 2)?.itemCount).toBe(1);
  });

  it('解除すると membership から消えて itemCount が減る', () => {
    const next = withItemToggled(toContentListsState(RESPONSE), 1, 10, false);

    expect(next.membership.get(10)).toBeUndefined();
    expect(next.lists.find((l) => l.id === 1)?.itemCount).toBe(1);
  });

  it('他リストの所属は残す', () => {
    const base = withItemToggled(toContentListsState(RESPONSE), 2, 10, true);
    const next = withItemToggled(base, 1, 10, false);

    expect(next.membership.get(10)?.has(2)).toBe(true);
    expect(next.membership.get(10)?.has(1)).toBe(false);
  });

  // in-place mutate すると同一参照になり useSyncExternalStore が再レンダーしない
  it('元の state と Map を書き換えない', () => {
    const base = toContentListsState(RESPONSE);
    const next = withItemToggled(base, 2, 10, true);

    expect(next).not.toBe(base);
    expect(next.membership).not.toBe(base.membership);
    expect(base.membership.get(10)?.has(2)).toBe(false);
  });

  it('itemCount は 0 を下回らない', () => {
    const next = withItemToggled(toContentListsState(RESPONSE), 2, 99, false);
    expect(next.lists.find((l) => l.id === 2)?.itemCount).toBe(0);
  });
});

describe('withItemsToggled', () => {
  it('複数件をまとめて追加する', () => {
    const next = withItemsToggled(toContentListsState(RESPONSE), 2, [10, 11], true);

    expect(next.membership.get(10)?.has(2)).toBe(true);
    expect(next.membership.get(11)?.has(2)).toBe(true);
    expect(next.lists.find((l) => l.id === 2)?.itemCount).toBe(2);
  });

  it('既に入っている作品を含めても itemCount が二重に増えない', () => {
    const next = withItemsToggled(toContentListsState(RESPONSE), 1, [10, 12], true);
    expect(next.lists.find((l) => l.id === 1)?.itemCount).toBe(3);
  });

  it('複数件をまとめて解除する', () => {
    const next = withItemsToggled(toContentListsState(RESPONSE), 1, [10, 11], false);

    expect(next.membership.get(10)).toBeUndefined();
    expect(next.lists.find((l) => l.id === 1)?.itemCount).toBe(0);
  });
});

describe('withListUpserted', () => {
  it('新しいリストは末尾に足す', () => {
    const next = withListUpserted(toContentListsState(RESPONSE), meta({ id: 3, name: '新規' }));
    expect(next.lists.map((l) => l.id)).toEqual([1, 2, 3]);
  });

  it('既存 id は位置を保ったまま差し替える', () => {
    const next = withListUpserted(toContentListsState(RESPONSE), meta({ id: 1, name: '改名' }));
    expect(next.lists.map((l) => l.id)).toEqual([1, 2]);
    expect(next.lists[0].name).toBe('改名');
  });
});

describe('withListRemoved', () => {
  it('リストと、そのリストへの所属を両方消す', () => {
    const next = withListRemoved(toContentListsState(RESPONSE), 1);

    expect(next.lists.map((l) => l.id)).toEqual([2]);
    // membership に消えたリストの id が残ると、サブメニューのチェックが亡霊になる
    expect(next.membership.get(10)).toBeUndefined();
    expect(next.membership.get(11)).toBeUndefined();
  });

  it('他リストへの所属は残す', () => {
    const base = withItemToggled(toContentListsState(RESPONSE), 2, 10, true);
    const next = withListRemoved(base, 1);

    expect(next.membership.get(10)?.has(2)).toBe(true);
  });
});
