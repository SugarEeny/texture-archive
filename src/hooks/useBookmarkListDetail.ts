/**
 * 責務: ブックマークリスト 1 件の詳細の取得と、並べ替え・外すの楽観更新。
 * 利用元: BookmarkListPage
 * 依存: api.getBookmarkList / reorderBookmarkListItems / removeBookmarkListItem、
 *       bookmarkListItemsState（純粋関数）、bookmarkListsStore（サイドバーの件数）
 * 注意:
 *   - 取得結果は**どの id のものか**を持たせ、遷移直後に前のリストを出さない
 *     （ページ側も key={id} で作り直すが、フック単体でも引きずらない）。
 *   - 楽観更新: 先に画面へ反映 → 通信 → 失敗なら**その操作の逆適用**で戻す
 *     （待ち時間中に成功した別の操作まで消さない）。外す = 元の位置へ戻す / 並べ替え = 送る前の並び。
 *   - 項目数が変わったらサイドバーの件数（itemCount）へ合わせる。
 *   - 他人のリストを開いている間は bookmarkLists の合図で取り直す（自分発のみの合図は無視）。
 *     取り直しが 404 なら status='shareEnded'（一度読めていたものが見えなくなった = 共有終了・削除）。
 *     最初の取得の失敗は従来どおり notFound。404 以外の失敗は今の表示を残す。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { ApiError } from '../services/apiFetch';
import { useServerEvent } from './useServerEvents';
import { getClientId } from '../utils/clientId';
import { isOwnOnlyEvent } from '../utils/serverEvents/eventOrigin';
import { logger } from '../utils/logger';
import { syncBookmarkListItemCount } from '../utils/bookmarkListsStore';
import {
  withBookmarkRemoved,
  withItemInserted,
  withItemsMoved,
  withItemsOrder
} from '../utils/bookmarkListItemsState';
import {
  buildBookmarkListEntries,
  type BookmarkListEntry
} from '../components/bookmarkList/bookmarkListEntry';
import type { BookmarkListDetail, BookmarkListItemDto } from '../types/bookmarkList';

export type BookmarkListDetailStatus = 'loading' | 'ready' | 'notFound' | 'shareEnded';

interface Loaded {
  id: number;
  detail: BookmarkListDetail | null;
  /** 一度読めたあとに 404 になった */
  ended?: boolean;
}

export function useBookmarkListDetail(listId: number) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const invalidId = !Number.isInteger(listId) || listId <= 0;

  useEffect(() => {
    if (invalidId) return;
    let cancelled = false;
    api
      .getBookmarkList(listId)
      .then((detail) => {
        if (!cancelled) setLoaded({ id: listId, detail });
      })
      .catch((e) => {
        if (cancelled) return;
        logger.error('useBookmarkListDetail', 'ブックマークリストの取得に失敗しました', e);
        setLoaded({ id: listId, detail: null });
      });
    return () => {
      cancelled = true;
    };
  }, [listId, invalidId]);

  const current = loaded?.id === listId ? loaded : null;
  const detail = current?.detail ?? null;
  const status: BookmarkListDetailStatus = invalidId
    ? 'notFound'
    : current === null
      ? 'loading'
      : detail
        ? 'ready'
        : current.ended
          ? 'shareEnded'
          : 'notFound';

  // 他人のリストは共有の変化が自分の操作では反映されないので、合図で取り直す
  const watching = detail !== null && !detail.isOwner;
  useServerEvent(
    'bookmarkLists',
    (payload) => {
      if (isOwnOnlyEvent(payload, getClientId())) return;
      api
        .getBookmarkList(listId)
        .then((next) =>
          setLoaded((l) => (l?.id === listId && l.detail ? { id: listId, detail: next } : l))
        )
        .catch((e) => {
          if (e instanceof ApiError && e.status === 404) {
            setLoaded((l) =>
              l?.id === listId && l.detail ? { id: listId, detail: null, ended: true } : l
            );
            return;
          }
          logger.error('useBookmarkListDetail', 'ブックマークリストの再取得に失敗しました', e);
        });
    },
    watching
  );

  const entries: BookmarkListEntry[] = useMemo(
    () => (detail ? buildBookmarkListEntries(detail) : []),
    [detail]
  );

  /** 項目配列だけを差し替える（別のリストの取得結果が来ていたら触らない） */
  const patchItems = useCallback(
    (update: (items: BookmarkListItemDto[]) => BookmarkListItemDto[]) => {
      setLoaded((l) => {
        if (!l || l.id !== listId || !l.detail) return l;
        const items = update(l.detail.items);
        return items === l.detail.items ? l : { ...l, detail: { ...l.detail, items } };
      });
    },
    [listId]
  );

  const itemCount = detail?.items.length;
  useEffect(() => {
    if (itemCount != null) syncBookmarkListItemCount(listId, itemCount);
  }, [listId, itemCount]);

  const moveItem = useCallback(
    (from: number, to: number) => {
      if (!detail) return;
      const before = detail.items;
      const next = withItemsMoved(before, from, to);
      if (next === before) return;
      patchItems(() => next);
      const beforeIds = before.map((i) => i.bookmarkId);
      api
        .reorderBookmarkListItems(
          listId,
          next.map((i) => i.bookmarkId)
        )
        .catch((e) => {
          logger.error('useBookmarkListDetail', '並び順の保存に失敗しました', e);
          patchItems((items) => withItemsOrder(items, beforeIds));
        });
    },
    [detail, listId, patchItems]
  );

  const removeItem = useCallback(
    (bookmarkId: number) => {
      if (!detail) return;
      const index = detail.items.findIndex((i) => i.bookmarkId === bookmarkId);
      if (index < 0) return;
      const removed = detail.items[index];
      patchItems((items) => withBookmarkRemoved(items, bookmarkId));
      api.removeBookmarkListItem(listId, bookmarkId).catch((e) => {
        logger.error('useBookmarkListDetail', 'ブックマークリストからの削除に失敗しました', e);
        patchItems((items) => withItemInserted(items, removed, index));
      });
    },
    [detail, listId, patchItems]
  );

  return { status, detail, entries, moveItem, removeItem };
}
