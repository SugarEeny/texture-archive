/**
 * 責務: プレイリスト（保存された再生キュー）一覧の単一ストア。useSyncExternalStore で配信し、取得は dedup する
 * 利用元: usePlaylists（サイドバー・保存ダイアログ・カードメニュー）
 * 依存: api.getPlaylists ほか / playlistsState の純粋関数 / logger
 * 注意: contentListsStore と同型。**getSnapshot は値のキャッシュを返すだけで通信しない**
 *       （null = 未取得、空配列 = 0件。この2つを区別しないとスケルトンと空状態が出し分けられない）。
 *       保存は楽観更新（先に画面へ反映 → 通信 → 失敗したら巻き戻す）。
 *       **作成だけは楽観挿入しない** — id がサーバー採番なので、仮 id で挿すと直後の
 *       項目追加が存在しないプレイリストを指す。
 *       状態遷移は playlistsState.ts の純粋関数へ委譲する（配列を毎回作り直すため）。
 */
import { api } from '../services/api';
import { logger } from './logger';
import type { PlaylistDto, PlaylistPatch } from '../types/playlist';
import {
  withPlaylistUpserted,
  withPlaylistRemoved,
  withPlaylistOrder,
  withItemCount
} from './playlistsState';

let listeners = new Set<() => void>();
let value: PlaylistDto[] | null = null;
let inflight: Promise<void> | null = null;

function emit(): void {
  for (const l of listeners) l();
}

export function subscribePlaylists(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま保持している一覧。null は「まだ取得していない」（0件と区別する） */
export function getPlaylistsState(): PlaylistDto[] | null {
  return value;
}

/** 一覧を取得する。取得済み or 進行中なら通信しない */
export function ensurePlaylistsLoaded(): Promise<void> {
  if (value !== null) return Promise.resolve();
  if (inflight) return inflight;
  const p = api
    .getPlaylists()
    .then((list) => {
      value = list;
      emit();
    })
    .catch((e) => {
      logger.error('playlistsStore', 'プレイリストの取得に失敗しました', e);
    })
    .finally(() => {
      // reject した Promise を残さない（次の呼び出しで再試行できるようにする）
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

/**
 * 楽観更新の共通形。next を先に反映し、通信が失敗したら rollback で戻す。
 *
 * **巻き戻しはスナップショットの差し戻しでなく「その操作の逆適用」にする**。
 * 連打・複数タブを前提にしているので、失敗した操作の待ち時間中に成功した別の操作まで
 * 巻き戻してはいけない（contentListsStore と同じ理由）。
 */
async function optimistic(
  next: PlaylistDto[],
  request: () => Promise<unknown>,
  rollback: (current: PlaylistDto[]) => PlaylistDto[],
  failureMessage: string
): Promise<boolean> {
  value = next;
  emit();
  try {
    await request();
    return true;
  } catch (e) {
    logger.error('playlistsStore', failureMessage, e);
    if (value) {
      value = rollback(value);
      emit();
    }
    return false;
  }
}

/**
 * 作成。**楽観挿入しない** — id はサーバー採番で、仮 id で挿すと直後の項目追加が
 * 存在しないプレイリストを指す。成功したら返ってきた行を足す。
 */
export async function createPlaylist(name: string, icon?: string): Promise<PlaylistDto | null> {
  try {
    const created = await api.createPlaylist(name, icon);
    value = withPlaylistUpserted(value ?? [], created);
    emit();
    return created;
  } catch (e) {
    logger.error('playlistsStore', 'プレイリストの作成に失敗しました', e);
    return null;
  }
}

export async function updatePlaylist(id: number, patch: PlaylistPatch): Promise<boolean> {
  const current = value?.find((p) => p.id === id);
  if (!value || !current) return false;
  const before = current;
  return optimistic(
    withPlaylistUpserted(value, { ...current, ...patch }),
    () => api.updatePlaylist(id, patch),
    (v) => withPlaylistUpserted(v, before),
    'プレイリストの更新に失敗しました'
  );
}

export async function deletePlaylist(id: number): Promise<boolean> {
  const removed = value?.find((p) => p.id === id);
  if (!value || !removed) return false;
  return optimistic(
    withPlaylistRemoved(value, id),
    () => api.deletePlaylist(id),
    (v) => withPlaylistUpserted(v, removed),
    'プレイリストの削除に失敗しました'
  );
}

/** サイドバーの並べ替え。ids は自分のプレイリストだけ */
export async function reorderPlaylists(ids: number[]): Promise<boolean> {
  if (!value) return false;
  const before = value;
  return optimistic(
    withPlaylistOrder(value, ids),
    () => api.reorderPlaylists(ids),
    () => before,
    '並び順の保存に失敗しました'
  );
}

/**
 * 詳細ページで項目を足し引きしたときに、サイドバーの件数を合わせる。
 * 通信は詳細側が済ませているのでここは表示の同期だけ（未取得なら何もしない）。
 */
export function syncPlaylistItemCount(id: number, itemCount: number): void {
  if (!value) return;
  const next = withItemCount(value, id, itemCount);
  if (next === value) return;
  value = next;
  emit();
}

/**
 * ログアウト時に捨てる。**userScopedCaches へ登録済み** —
 * ログアウトはページリロードを伴わないので、無効化しないと同じタブで別ユーザーが
 * ログインした時に前ユーザーのプレイリストがサイドバーに残る。
 */
export function invalidatePlaylists(): void {
  value = null;
  inflight = null;
  emit();
}

/** テスト専用 */
export function resetPlaylistsStoreForTest(): void {
  listeners = new Set();
  value = null;
  inflight = null;
}

/** テスト専用: 通信せずに一覧を流し込む */
export function seedPlaylistsForTest(list: PlaylistDto[]): void {
  value = list;
  emit();
}
