/**
 * 責務: ブックマークリスト一覧の単一ストア。useSyncExternalStore で配信し、取得は dedup する
 * 利用元: useBookmarkLists（サイドバー・ダイアログホスト）
 * 依存: api.getBookmarkLists ほか / playlistsState の総称な純粋関数 / logger
 * 注意: playlistsStore と同型。**getSnapshot は値のキャッシュを返すだけで通信しない**
 *       （null = 未取得、空配列 = 0件）。保存は楽観更新（先に反映 → 通信 → 失敗なら逆適用で戻す）。
 *       **作成だけは楽観挿入しない** — id がサーバー採番で、仮 id だと直後の項目追加が空を指す。
 *       **userScopedCaches へ登録済み**（ログアウトでリロードしないため）。
 */
import { api } from '../services/api';
import { logger } from './logger';
import type { BookmarkListDto, BookmarkListPatch } from '../types/bookmarkList';
import {
  withPlaylistUpserted,
  withPlaylistRemoved,
  withPlaylistOrder,
  withItemCount
} from './playlistsState';

let listeners = new Set<() => void>();
let value: BookmarkListDto[] | null = null;
let inflight: Promise<void> | null = null;

function emit(): void {
  for (const l of listeners) l();
}

export function subscribeBookmarkLists(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま保持している一覧。null は「まだ取得していない」（0件と区別する） */
export function getBookmarkListsState(): BookmarkListDto[] | null {
  return value;
}

/** 一覧を取得する。取得済み or 進行中なら通信しない */
export function ensureBookmarkListsLoaded(): Promise<void> {
  if (value !== null) return Promise.resolve();
  if (inflight) return inflight;
  const p = api
    .getBookmarkLists()
    .then((list) => {
      value = list;
      emit();
    })
    .catch((e) => {
      logger.error('bookmarkListsStore', 'ブックマークリストの取得に失敗しました', e);
    })
    .finally(() => {
      // reject した Promise を残さない（次の呼び出しで再試行できるようにする）
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

/**
 * 一覧を取り直す（他の端末・他人の変更の合図用）。未取得なら何もしない（最初の取得に任せる）。
 * 取得中なら重ねない。失敗しても既存の一覧は残す。
 */
export function refreshBookmarkLists(): Promise<void> {
  if (value === null || inflight) return inflight ?? Promise.resolve();
  const p = api
    .getBookmarkLists()
    .then((list) => {
      value = list;
      emit();
    })
    .catch((e) => {
      logger.error('bookmarkListsStore', 'ブックマークリストの再取得に失敗しました', e);
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

/**
 * 楽観更新の共通形。**巻き戻しは「その操作の逆適用」**にする
 * （待ち時間中に成功した別の操作まで戻さない。playlistsStore と同じ理由）。
 */
async function optimistic(
  next: BookmarkListDto[],
  request: () => Promise<unknown>,
  rollback: (current: BookmarkListDto[]) => BookmarkListDto[],
  failureMessage: string
): Promise<boolean> {
  value = next;
  emit();
  try {
    await request();
    return true;
  } catch (e) {
    logger.error('bookmarkListsStore', failureMessage, e);
    if (value) {
      value = rollback(value);
      emit();
    }
    return false;
  }
}

/** 作成。楽観挿入しない。成功したら返ってきた行を足す */
export async function createBookmarkList(
  name: string,
  icon?: string,
  isShared?: boolean
): Promise<BookmarkListDto | null> {
  try {
    const created =
      (await isShared) === undefined
        ? await api.createBookmarkList(name, icon)
        : await api.createBookmarkList(name, icon, isShared);
    value = withPlaylistUpserted(value ?? [], created);
    emit();
    return created;
  } catch (e) {
    logger.error('bookmarkListsStore', 'ブックマークリストの作成に失敗しました', e);
    return null;
  }
}

export async function updateBookmarkList(id: number, patch: BookmarkListPatch): Promise<boolean> {
  const current = value?.find((l) => l.id === id);
  if (!value || !current) return false;
  const before = current;
  return optimistic(
    withPlaylistUpserted(value, { ...current, ...patch }),
    () => api.updateBookmarkList(id, patch),
    (v) => withPlaylistUpserted(v, before),
    'ブックマークリストの更新に失敗しました'
  );
}

export async function deleteBookmarkList(id: number): Promise<boolean> {
  const removed = value?.find((l) => l.id === id);
  if (!value || !removed) return false;
  return optimistic(
    withPlaylistRemoved(value, id),
    () => api.deleteBookmarkList(id),
    (v) => withPlaylistUpserted(v, removed),
    'ブックマークリストの削除に失敗しました'
  );
}

/** サイドバーの並べ替え。ids は自分のリストだけ */
export async function reorderBookmarkLists(ids: number[]): Promise<boolean> {
  if (!value) return false;
  const before = value;
  return optimistic(
    withPlaylistOrder(value, ids),
    () => api.reorderBookmarkLists(ids),
    () => before,
    '並び順の保存に失敗しました'
  );
}

/** 詳細で項目を足し引きしたときにサイドバーの件数を合わせる（通信は呼び出し側が済ませている） */
export function syncBookmarkListItemCount(id: number, itemCount: number): void {
  if (!value) return;
  const next = withItemCount(value, id, itemCount);
  if (next === value) return;
  value = next;
  emit();
}

/** ログアウト時に捨てる（userScopedCaches へ登録済み） */
export function invalidateBookmarkLists(): void {
  value = null;
  inflight = null;
  emit();
}

/** テスト専用 */
export function resetBookmarkListsStoreForTest(): void {
  listeners = new Set();
  value = null;
  inflight = null;
}

/** テスト専用: 通信せずに一覧を流し込む */
export function seedBookmarkListsForTest(list: BookmarkListDto[]): void {
  value = list;
  emit();
}
