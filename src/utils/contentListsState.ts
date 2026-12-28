/**
 * 責務: マイリストの状態（リスト一覧 + 所属関係）に対する純粋な変換関数
 * 利用元: contentListsStore（楽観更新の計算をここに委譲する）
 * 依存: なし（副作用も通信も持たない）
 * 注意: **state / lists / membership の Map は毎回作り直す**。in-place mutate すると
 *       同一参照になり useSyncExternalStore が再レンダーしない。
 */
import type { ContentListMeta, ContentListsResponse } from '../services/api';

export interface ContentListsState {
  readonly lists: readonly ContentListMeta[];
  /** contentId → (listId → 追加時刻 epoch ms)。★とサブメニューのチェック判定に使う */
  readonly membership: ReadonlyMap<number, ReadonlyMap<number, number>>;
}

/** 未取得と 0 件を区別するため、0 件側はこの固定参照を使う */
export const EMPTY_CONTENT_LISTS_STATE: ContentListsState = {
  lists: [],
  membership: new Map()
};

export function toContentListsState(response: ContentListsResponse): ContentListsState {
  const membership = new Map<number, Map<number, number>>();
  for (const item of response.items) {
    const byList = membership.get(item.contentId) ?? new Map<number, number>();
    byList.set(item.listId, Date.parse(item.addedAt));
    membership.set(item.contentId, byList);
  }
  return { lists: response.lists, membership };
}

/** システムリスト（お気に入り）の id。まだ取得できていなければ null */
export function getFavoritesListId(state: ContentListsState): number | null {
  return state.lists.find((l) => l.isSystem)?.id ?? null;
}

/** itemCount を差分だけ動かす。0 を下回らせない（楽観更新のズレで負数にしない） */
function withItemCountDelta(
  lists: readonly ContentListMeta[],
  listId: number,
  delta: number
): readonly ContentListMeta[] {
  if (delta === 0) return lists;
  return lists.map((l) =>
    l.id === listId ? { ...l, itemCount: Math.max(0, l.itemCount + delta) } : l
  );
}

/**
 * membership を書き換えた新しい Map を返し、実際に変化した件数を添えて返す。
 * itemCount の増減に「既に入っていたか」の判定が要るため、件数を呼び出し側へ渡す。
 */
function applyMembership(
  base: ReadonlyMap<number, ReadonlyMap<number, number>>,
  listId: number,
  contentIds: readonly number[],
  next: boolean
): { membership: Map<number, ReadonlyMap<number, number>>; changed: number } {
  const membership = new Map(base);
  let changed = 0;

  for (const contentId of contentIds) {
    const current = membership.get(contentId);
    if (next) {
      if (current?.has(listId)) continue;
      const byList = new Map(current ?? []);
      byList.set(listId, Date.now());
      membership.set(contentId, byList);
      changed += 1;
    } else {
      if (!current?.has(listId)) continue;
      const byList = new Map(current);
      byList.delete(listId);
      // 所属が無くなった作品はキーごと落とす（membership.get(id) が undefined に戻る）
      if (byList.size === 0) membership.delete(contentId);
      else membership.set(contentId, byList);
      changed += 1;
    }
  }
  return { membership, changed };
}

export function withItemsToggled(
  state: ContentListsState,
  listId: number,
  contentIds: readonly number[],
  next: boolean
): ContentListsState {
  const { membership, changed } = applyMembership(state.membership, listId, contentIds, next);
  return {
    lists: withItemCountDelta(state.lists, listId, next ? changed : -changed),
    membership
  };
}

export function withItemToggled(
  state: ContentListsState,
  listId: number,
  contentId: number,
  next: boolean
): ContentListsState {
  return withItemsToggled(state, listId, [contentId], next);
}

/** 作成は末尾に足し、既存 id は**位置を保ったまま**差し替える（リネームで順序が飛ばない） */
export function withListUpserted(
  state: ContentListsState,
  list: ContentListMeta
): ContentListsState {
  const index = state.lists.findIndex((l) => l.id === list.id);
  const lists =
    index === -1 ? [...state.lists, list] : state.lists.map((l, i) => (i === index ? list : l));
  return { ...state, lists };
}

/** 削除を取り消すために必要な情報（並び位置と、落とした所属） */
export interface RemovedListSnapshot {
  list: ContentListMeta;
  /** 元の並び位置。末尾に足し直すとお気に入りが先頭でなくなる */
  index: number;
  /** そのリストに入っていた contentId → 追加時刻 */
  entries: ReadonlyArray<readonly [number, number]>;
}

/** 削除前に取っておくスナップショット。対象が無ければ null */
export function captureRemovedList(
  state: ContentListsState,
  listId: number
): RemovedListSnapshot | null {
  const index = state.lists.findIndex((l) => l.id === listId);
  if (index === -1) return null;
  const entries: [number, number][] = [];
  for (const [contentId, byList] of state.membership) {
    const addedAt = byList.get(listId);
    if (addedAt !== undefined) entries.push([contentId, addedAt]);
  }
  return { list: state.lists[index], index, entries };
}

/**
 * 削除の取り消し。**位置と所属だけを戻し、他リストへの操作は残す** —
 * 削除の通信中に別リストへ入れた作品まで巻き戻してはいけない。
 */
export function withListRestored(
  state: ContentListsState,
  snapshot: RemovedListSnapshot
): ContentListsState {
  const lists = [...state.lists];
  lists.splice(Math.min(snapshot.index, lists.length), 0, snapshot.list);

  const membership = new Map(state.membership);
  for (const [contentId, addedAt] of snapshot.entries) {
    const byList = new Map(membership.get(contentId) ?? []);
    byList.set(snapshot.list.id, addedAt);
    membership.set(contentId, byList);
  }
  return { lists, membership };
}

/**
 * リストを消す。**membership からも該当 listId を掃除する** —
 * 残すとサブメニューのチェックが存在しないリストを指したままになる。
 */
export function withListRemoved(state: ContentListsState, listId: number): ContentListsState {
  const membership = new Map<number, ReadonlyMap<number, number>>();
  for (const [contentId, byList] of state.membership) {
    if (!byList.has(listId)) {
      membership.set(contentId, byList);
      continue;
    }
    const next = new Map(byList);
    next.delete(listId);
    if (next.size > 0) membership.set(contentId, next);
  }
  return { lists: state.lists.filter((l) => l.id !== listId), membership };
}
