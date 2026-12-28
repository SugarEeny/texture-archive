import type { BookmarkListItemDto } from '../types/bookmarkList';

/**
 * ブックマークリストの項目配列の純粋関数（詳細ページの楽観更新用）。
 * 変化が無いときは同じ配列を返す（参照が変わらなければ再描画しない）。
 */

/** 並べ替え。from の項目を to の位置へ動かし、position を 0 から振り直す */
export function withItemsMoved(
  items: BookmarkListItemDto[],
  from: number,
  to: number
): BookmarkListItemDto[] {
  if (from === to) return items;
  if (from < 0 || from >= items.length || to < 0 || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next.map((item, position) => (item.position === position ? item : { ...item, position }));
}

/** bookmarkId の並びへ合わせる（失敗時の巻き戻し）。含まれない項目は後ろへ、知らない id は無視 */
export function withItemsOrder(
  items: BookmarkListItemDto[],
  bookmarkIds: number[]
): BookmarkListItemDto[] {
  const rank = new Map(bookmarkIds.map((id, i) => [id, i]));
  const rankOf = (item: BookmarkListItemDto) =>
    rank.get(item.bookmarkId) ?? Number.MAX_SAFE_INTEGER;
  // sort は安定なので、含まれない項目同士は元の順を保つ
  return [...items].sort((a, b) => rankOf(a) - rankOf(b));
}

/** 1 件外す。**position は詰め直さない**（サーバー側も詰めておらず、並べ替えで食い違うため） */
export function withBookmarkRemoved(
  items: BookmarkListItemDto[],
  bookmarkId: number
): BookmarkListItemDto[] {
  const next = items.filter((i) => i.bookmarkId !== bookmarkId);
  return next.length === items.length ? items : next;
}

/** 外した項目を index の位置へ戻す（失敗時の巻き戻し）。既にあれば何もしない */
export function withItemInserted(
  items: BookmarkListItemDto[],
  item: BookmarkListItemDto,
  index: number
): BookmarkListItemDto[] {
  if (items.some((i) => i.bookmarkId === item.bookmarkId)) return items;
  const next = [...items];
  next.splice(Math.min(Math.max(index, 0), next.length), 0, item);
  return next;
}
