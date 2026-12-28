import { useCallback, useSyncExternalStore } from 'react';
import {
  subscribeContentLists,
  getContentListsState,
  toggleListItem
} from '../utils/contentListsStore';
import { getFavoritesListId } from '../utils/contentListsState';

/** 未取得のときに返す固定参照。毎回 new Map() を作ると購読側が無駄に再レンダーする */
const EMPTY: ReadonlyMap<number, number> = new Map();

/**
 * 指定した作品が入っているリスト集合と、その付け外し。
 *
 * **このフックは取得（ensureContentListsLoaded）を発火しない**。発火するのは
 * useContentLists 側だけで、サイドバーのマイリストセクションが常時マウントされている
 * 実アプリでは必ず先に読み込まれている。カード1枚ずつが取得を叩く形にすると、
 * 仮想リストのマウント／アンマウントのたびに dedup 判定が走り、かつ ContentCard の
 * 既存テスト全部に api モックが必要になる（テストの巻き込みを避ける）。
 *
 * ★の状態を props で流さず各カードがここで購読するので、ContentCard / ContentRowShell の
 * React.memo 比較関数を変えずに済む（favoritesStore が解いたのと同じ問題）。
 */
export function useContentListMembership(contentId: number) {
  const state = useSyncExternalStore(subscribeContentLists, getContentListsState);

  const listIds = state?.membership.get(contentId) ?? EMPTY;
  const favoritesListId = state === null ? null : getFavoritesListId(state);

  const toggle = useCallback(
    (listId: number, next: boolean) => {
      void toggleListItem(listId, contentId, next);
    },
    [contentId]
  );

  const toggleFavorite = useCallback(
    (next: boolean) => {
      if (favoritesListId === null) return;
      void toggleListItem(favoritesListId, contentId, next);
    },
    [favoritesListId, contentId]
  );

  return {
    listIds,
    isFavorite: favoritesListId !== null && listIds.has(favoritesListId),
    isLoaded: state !== null,
    toggle,
    toggleFavorite
  };
}
