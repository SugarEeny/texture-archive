/**
 * 責務: マイリスト（作品単位のお気に入り / ブックマーク）の単一ストア。useSyncExternalStore で配信し、取得は dedup する
 * 利用元: useContentLists（サイドバー・フィルタ）/ useContentListMembership（カードの★・サブメニュー・詳細・ビューアー）
 * 依存: api.getContentLists ほか / contentListsState の純粋関数 / useContentsCache の invalidateCache / logger
 * 注意: favoritesStore と同じ理由でモジュールストアにしている。**一覧レスポンスに所属情報を載せない**
 *       （載せると楽観値と古いサーバー値が並存し、解消のための再取得で VirtuosoGrid のスクロール位置が飛ぶ）。
 *       このストアが唯一の真実源で、保存は楽観更新（先に画面へ反映 → PUT/DELETE → 失敗したら巻き戻す）。
 *       getSnapshot は値のキャッシュを返すだけで通信しない（null = 未取得、空 state = 0件）。
 *       状態遷移は contentListsState.ts の純粋関数へ委譲する（Map を毎回作り直すため）。
 */
import { api } from '../services/api';
import { invalidateCache } from '../hooks/useContentsCache';
import { logger } from './logger';
import type { ContentListMeta, ContentListsResponse, ContentListPatch } from '../services/api';
import {
  type ContentListsState,
  toContentListsState,
  withItemsToggled,
  withListUpserted,
  withListRemoved,
  withListRestored,
  captureRemovedList
} from './contentListsState';

let listeners = new Set<() => void>();
let value: ContentListsState | null = null;
let inflight: Promise<void> | null = null;

function emit(): void {
  for (const l of listeners) l();
}

export function subscribeContentLists(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま保持している状態。null は「まだ取得していない」（0件と区別する） */
export function getContentListsState(): ContentListsState | null {
  return value;
}

/** マイリストを取得する。取得済み or 進行中なら通信しない */
export function ensureContentListsLoaded(): Promise<void> {
  if (value !== null) return Promise.resolve();
  if (inflight) return inflight;
  const p = api
    .getContentLists()
    .then((response) => {
      value = toContentListsState(response);
      emit();
    })
    .catch((e) => {
      logger.error('contentListsStore', 'マイリストの取得に失敗しました', e);
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

/**
 * 楽観更新の共通形。next を先に反映し、通信が失敗したら rollback で戻す。
 *
 * **巻き戻しはスナップショットの差し戻しでなく「その操作の逆適用」にする**。
 * 連打・複数タブを前提にした設計（項目の PUT/DELETE を冪等にした理由がまさにそれ）なので、
 * 失敗した操作の待ち時間中に成功した別の操作まで巻き戻してはいけない。
 */
async function optimistic(
  next: ContentListsState,
  request: () => Promise<unknown>,
  rollback: (current: ContentListsState) => ContentListsState,
  failureMessage: string
): Promise<boolean> {
  value = next;
  emit();
  try {
    await request();
    return true;
  } catch (e) {
    logger.error('contentListsStore', failureMessage, e);
    if (value !== null) {
      value = rollback(value);
      emit();
    }
    return false;
  }
}

/**
 * 作品をリストに入れる / 外す。先に画面へ反映し、失敗したら元へ戻す。成功したら true。
 *
 * 取得済みなら**同期的に**画面へ反映する（await を挟むと星の反応が1マイクロタスク遅れる）。
 */
export function toggleListItem(listId: number, contentId: number, next: boolean): Promise<boolean> {
  return setListItems(listId, [contentId], next);
}

/** 選択モードからの一括操作。1件でもこちらを通る（差分計算は contentListsState 側） */
export function setListItems(
  listId: number,
  contentIds: number[],
  next: boolean
): Promise<boolean> {
  const current = value;
  if (current === null) {
    // 星を出すのは取得後なので通常は起きない経路
    return ensureContentListsLoaded().then(() =>
      value === null ? false : setListItems(listId, contentIds, next)
    );
  }
  const single = contentIds.length === 1;
  return optimistic(
    withItemsToggled(current, listId, contentIds, next),
    () =>
      single
        ? api.setContentListItem(listId, contentIds[0], next)
        : api.setContentListItems(listId, contentIds, next),
    // 逆向きにトグルし直す（この操作のぶんだけを取り消す）
    (v) => withItemsToggled(v, listId, contentIds, !next),
    'リストの更新に失敗しました'
  ).then((ok) => {
    // マイリストページは `/contents?list=<id>` の一覧そのもの。このストアだけ直しても
    // 一覧キャッシュ（TTL 5分）は古いままで、リロードするまで増減が出ない。
    // 失敗時は巻き戻し済みで一覧も古くないので、成功したときだけ stale 化する
    if (ok) invalidateCache();
    return ok;
  });
}

/**
 * リストを作る。**ここだけ楽観挿入しない** — id がサーバー採番なので、
 * 仮 id で先に挿すと直後の項目追加が存在しないリストを指してしまう。
 * 作成できたらメタを返し、失敗したら null。
 */
export async function createContentList(
  name: string,
  icon?: string
): Promise<ContentListMeta | null> {
  try {
    const created = await api.createContentList(name, icon);
    if (value !== null) {
      value = withListUpserted(value, created);
      emit();
    }
    return created;
  } catch (e) {
    logger.error('contentListsStore', 'リストの作成に失敗しました', e);
    return null;
  }
}

/** 名前 / アイコン / 共有フラグの更新。楽観更新して失敗したら戻す */
export function renameContentList(id: number, patch: ContentListPatch): Promise<boolean> {
  const current = value;
  if (current === null) return Promise.resolve(false);
  const target = current.lists.find((l) => l.id === id);
  if (!target) return Promise.resolve(false);

  return optimistic(
    withListUpserted(current, { ...target, ...patch }),
    () => api.updateContentList(id, patch),
    // 更新前のメタへ戻す（項目の増減には触らない）
    (v) => withListUpserted(v, target),
    'リストの更新に失敗しました'
  );
}

/** リストの削除。membership の掃除も withListRemoved 側でやる */
export function removeContentList(id: number): Promise<boolean> {
  const current = value;
  if (current === null) return Promise.resolve(false);

  // 位置と所属を控えてから消す（末尾に足し直すとお気に入りが先頭でなくなる）
  const snapshot = captureRemovedList(current, id);
  if (!snapshot) return Promise.resolve(false);

  return optimistic(
    withListRemoved(current, id),
    () => api.deleteContentList(id),
    (v) => withListRestored(v, snapshot),
    'リストの削除に失敗しました'
  );
}

/**
 * 読み込み済みのマイリストを捨てて次回参照時に取り直させる。
 * ユーザー個人のデータなのでユーザー切替時（login / logout）に必ず呼ぶ（userScopedCaches 経由）。
 */
export function invalidateContentLists(): void {
  value = null;
  inflight = null;
  emit();
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetContentListsStoreForTest(): void {
  listeners = new Set();
  value = null;
  inflight = null;
}

/** テスト専用: 通信せずに状態を仕込む（★の表示を検証するテスト用） */
export function seedContentListsForTest(response: ContentListsResponse): void {
  value = toContentListsState(response);
  emit();
}
