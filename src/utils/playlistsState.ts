import type { PlaylistItemDto } from '../types/playlist';

/**
 * プレイリスト一覧・項目一覧の状態遷移（純関数）。
 *
 * ストア（playlistsStore）は副作用と通信だけを持ち、遷移はここに閉じる
 * （contentListsState.ts と同じ切り分け）。
 *
 * **配列は毎回作り直す**。in-place で書き換えると同一参照のままになり
 * useSyncExternalStore が再レンダーしない。逆に**変化が無ければ同一参照を返す**
 * （呼び出し側が `if (next === prev) return;` で無駄な通知を握り潰せる）。
 */

/**
 * 一覧の行の最小形。プレイリストとブックマークリストが同じ関数を使えるよう、
 * 総称の制約はこれだけにする
 */
export interface SortableListRow {
  id: number;
  sortOrder: number;
  createdAt: string;
  itemCount: number;
}

/** サイドバーの表示順。sortOrder 昇順、同値は作成順 */
function bySortOrder(a: SortableListRow, b: SortableListRow): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.createdAt.localeCompare(b.createdAt);
}

/** 作成・リネーム・共有トグルの反映。同じ id があれば差し替え、無ければ足して並べ直す */
export function withPlaylistUpserted<T extends SortableListRow>(list: T[], playlist: T): T[] {
  const index = list.findIndex((p) => p.id === playlist.id);
  if (index === -1) return [...list, playlist].sort(bySortOrder);
  const next = [...list];
  next[index] = playlist;
  return next.sort(bySortOrder);
}

export function withPlaylistRemoved<T extends SortableListRow>(list: T[], id: number): T[] {
  const next = list.filter((p) => p.id !== id);
  return next.length === list.length ? list : next;
}

/**
 * 並べ替えの楽観更新。
 *
 * ids は**自分のプレイリストだけ**が並んだ配列（他人の共有分はドラッグ対象にしない）。
 * サーバ側と同じく、ids に無いものは触らず末尾の並びを保つ。sortOrder は 0 から
 * 詰めて振り直す（歯抜けを作らない）。
 */
export function withPlaylistOrder<T extends SortableListRow>(list: T[], ids: number[]): T[] {
  const rank = new Map(ids.map((id, i) => [id, i]));
  if (!list.some((p) => rank.has(p.id))) return list;
  const next = list.map((p) => {
    const r = rank.get(p.id);
    return r === undefined ? p : { ...p, sortOrder: r };
  });
  return next.sort(bySortOrder);
}

/** 項目の並べ替え（プレイリストページの dnd）。position を 0 から詰めて振り直す */
export function withItemMoved(
  items: PlaylistItemDto[],
  from: number,
  to: number
): PlaylistItemDto[] {
  if (from === to) return items;
  if (from < 0 || from >= items.length || to < 0 || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next.map((item, position) => (item.position === position ? item : { ...item, position }));
}

/**
 * 項目1件の削除。
 *
 * **position は詰め直さない**。サーバ側も詰めておらず、取得は
 * `orderBy: [{ position: 'asc' }, { id: 'asc' }]` のタイブレークで穴を吸収する。
 * ここで詰めると、次の並べ替えでサーバと食い違う。
 */
export function withItemRemoved(items: PlaylistItemDto[], itemId: number): PlaylistItemDto[] {
  const next = items.filter((i) => i.id !== itemId);
  return next.length === items.length ? items : next;
}

/** itemCount の増減を一覧側へ反映する（詳細で足し引きしたときにサイドバーの件数を合わせる） */
export function withItemCount<T extends SortableListRow>(
  list: T[],
  id: number,
  itemCount: number
): T[] {
  const index = list.findIndex((p) => p.id === id);
  if (index === -1 || list[index].itemCount === itemCount) return list;
  const next = [...list];
  next[index] = { ...next[index], itemCount };
  return next;
}
