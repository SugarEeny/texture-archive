import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  subscribeContentLists,
  getContentListsState,
  ensureContentListsLoaded,
  createContentList,
  renameContentList,
  removeContentList
} from '../utils/contentListsStore';
import { EMPTY_CONTENT_LISTS_STATE, getFavoritesListId } from '../utils/contentListsState';
import type { ContentListMeta, ContentListPatch } from '../services/api';

/**
 * マイリストの一覧と CRUD。
 *
 * **取得（ensureContentListsLoaded）を発火するのはこのフックだけ**。
 * サイドバーの「マイリスト」セクションが常時マウントされているので、
 * カード側（useContentListMembership）は取得済みの値を読むだけでよい。
 * カード1枚ずつが取得を叩く形にすると、仮想リストのマウント／アンマウントのたびに
 * dedup 判定が走り、既存のカード・詳細・ビューアーのテスト全部に api モックが必要になる。
 */
export function useContentLists() {
  const state = useSyncExternalStore(subscribeContentLists, getContentListsState);

  useEffect(() => {
    void ensureContentListsLoaded();
  }, []);

  const resolved = state ?? EMPTY_CONTENT_LISTS_STATE;

  /** 作成者本人のリストだけ（他人の共有リストは編集できないので追加先に出さない）。
   *  参照が毎回変わると、渡した先を memo 化したときに効かなくなる */
  const ownLists = useMemo(() => resolved.lists.filter((l) => l.isOwner), [resolved.lists]);

  const create = useCallback(
    (name: string, icon?: string): Promise<ContentListMeta | null> => createContentList(name, icon),
    []
  );

  const update = useCallback((id: number, patch: ContentListPatch) => {
    void renameContentList(id, patch);
  }, []);

  const remove = useCallback((id: number) => {
    void removeContentList(id);
  }, []);

  /**
   * contentIds のうち何件がそのリストに入っているか。
   * **購読値（resolved）から数える** — レンダー中に getContentListsState() を直読みすると
   * useSyncExternalStore を経由しないため concurrent rendering で tearing し得る。
   */
  const countIncluded = useCallback(
    (listId: number, contentIds: readonly number[]) =>
      contentIds.filter((id) => resolved.membership.get(id)?.has(listId)).length,
    [resolved]
  );

  return {
    lists: resolved.lists,
    ownLists,
    countIncluded,
    favoritesListId: getFavoritesListId(resolved),
    isLoaded: state !== null,
    create,
    update,
    remove
  };
}
