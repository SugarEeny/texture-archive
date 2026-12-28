import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  subscribeBookmarkLists,
  getBookmarkListsState,
  ensureBookmarkListsLoaded,
  createBookmarkList,
  updateBookmarkList,
  deleteBookmarkList,
  reorderBookmarkLists
} from '../utils/bookmarkListsStore';
import type { BookmarkListDto, BookmarkListPatch } from '../types/bookmarkList';

const EMPTY: BookmarkListDto[] = [];

/**
 * ブックマークリストの一覧と CRUD。
 * 取得（ensureBookmarkListsLoaded）を発火するのは常時マウントのサイドバー節と
 * ダイアログホストだけ（usePlaylists と同じ理由。ストア側で dedup される）。
 */
export function useBookmarkLists() {
  const state = useSyncExternalStore(subscribeBookmarkLists, getBookmarkListsState);

  useEffect(() => {
    void ensureBookmarkListsLoaded();
  }, []);

  const create = useCallback(
    (name: string, icon?: string, isShared?: boolean) => createBookmarkList(name, icon, isShared),
    []
  );
  const update = useCallback(
    (id: number, patch: BookmarkListPatch) => updateBookmarkList(id, patch),
    []
  );
  const remove = useCallback((id: number) => deleteBookmarkList(id), []);
  const reorder = useCallback((ids: number[]) => reorderBookmarkLists(ids), []);

  return {
    bookmarkLists: state ?? EMPTY,
    /** null = 未取得。空配列 = 0件 */
    isLoading: state === null,
    create,
    update,
    remove,
    reorder
  };
}
