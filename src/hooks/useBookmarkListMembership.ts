/**
 * 責務: 1 件のブックマークが入っているリストの取得と、リストへの追加・解除・「作って追加」
 * 利用元: BookmarkListPicker（BookmarkListAddButton 経由）
 * 依存: api の所属 / 項目 API・bookmarkListsStore（一覧と itemCount の同期）
 * 注意: enabled（ポップオーバー / シートが開いている間）になったときだけ所属を取る。
 *       チェックは楽観更新で、失敗したら逆適用で戻す。追加の 1000 件上限はクライアントでも先に見る。
 *       手元の件数が古くてサーバーが上限の 400（code: bookmark_list_full）を返したときも同じ文言を出し、
 *       手元の件数を上限にそろえて次からは送る前に止める。
 *       作成は楽観挿入しない（id がサーバー採番。ストア側の方針と同じ）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { ApiError } from '../services/apiFetch';
import {
  createBookmarkList,
  getBookmarkListsState,
  syncBookmarkListItemCount
} from '../utils/bookmarkListsStore';
import { logger } from '../utils/logger';
import { MAX_BOOKMARK_LIST_ITEMS } from '../types/bookmarkList';
import type { BookmarkListItemMeta } from '../types/bookmarkList';

const DEFAULT_ICON = 'bookmark';
const LIMIT_MESSAGE = `1 つのリストに入れられるのは ${MAX_BOOKMARK_LIST_ITEMS} 件までです`;

function isListFull(e: unknown): boolean {
  if (!(e instanceof ApiError) || !e.detail || typeof e.detail !== 'object') return false;
  return (e.detail as { code?: unknown }).code === 'bookmark_list_full';
}

export function useBookmarkListMembership(
  bookmarkId: number,
  enabled: boolean,
  meta?: BookmarkListItemMeta
) {
  const [memberIds, setMemberIds] = useState<ReadonlySet<number>>(() => new Set());
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const memberRef = useRef(memberIds);
  const metaRef = useRef(meta);
  useEffect(() => {
    memberRef.current = memberIds;
    metaRef.current = meta;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    // 開くたびに最新を取り直す（非同期の開始なので effect 内の同期 setState ではない）
    void (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const ids = await api.getBookmarkListMemberships(bookmarkId);
        if (!cancelled) setMemberIds(new Set(ids));
      } catch (e) {
        logger.error('useBookmarkListMembership', '所属リストの取得に失敗しました', e);
        if (!cancelled) setError('所属リストの取得に失敗しました');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookmarkId, enabled]);

  const setMember = useCallback((listId: number, on: boolean) => {
    const next = new Set(memberRef.current);
    if (on) next.add(listId);
    else next.delete(listId);
    memberRef.current = next;
    setMemberIds(next);
  }, []);

  const add = useCallback(
    async (listId: number): Promise<boolean> => {
      setMember(listId, true);
      try {
        const { itemCount } = await api.addBookmarkListItem(listId, bookmarkId, metaRef.current);
        syncBookmarkListItemCount(listId, itemCount);
        return true;
      } catch (e) {
        logger.error('useBookmarkListMembership', '追加に失敗しました', e);
        setMember(listId, false);
        if (isListFull(e)) {
          syncBookmarkListItemCount(listId, MAX_BOOKMARK_LIST_ITEMS);
          setError(LIMIT_MESSAGE);
        } else {
          setError('ブックマークリストへの追加に失敗しました');
        }
        return false;
      }
    },
    [bookmarkId, setMember]
  );

  const remove = useCallback(
    async (listId: number): Promise<void> => {
      setMember(listId, false);
      try {
        const { itemCount } = await api.removeBookmarkListItem(listId, bookmarkId);
        syncBookmarkListItemCount(listId, itemCount);
      } catch (e) {
        logger.error('useBookmarkListMembership', '解除に失敗しました', e);
        setMember(listId, true);
        setError('ブックマークリストからの解除に失敗しました');
      }
    },
    [bookmarkId, setMember]
  );

  /** チェックの切り替え。入っていれば解除・無ければ追加 */
  const toggle = useCallback(
    async (listId: number): Promise<void> => {
      setError(null);
      if (memberRef.current.has(listId)) {
        await remove(listId);
        return;
      }
      const count = getBookmarkListsState()?.find((l) => l.id === listId)?.itemCount ?? 0;
      if (count >= MAX_BOOKMARK_LIST_ITEMS) {
        setError(LIMIT_MESSAGE);
        return;
      }
      await add(listId);
    },
    [add, remove]
  );

  /** 新しいリストを作り、そのまま入れる。作成に失敗したら false */
  const createAndAdd = useCallback(
    async (name: string): Promise<boolean> => {
      setError(null);
      const created = await createBookmarkList(name, DEFAULT_ICON);
      if (!created) {
        setError('ブックマークリストの作成に失敗しました');
        return false;
      }
      return add(created.id);
    },
    [add]
  );

  return { memberIds, isLoading, error, toggle, createAndAdd };
}
