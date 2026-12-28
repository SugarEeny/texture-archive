import type { PlaylistItemInput } from '../types/playlist';

/**
 * 責務: プレイリストの作成 / 編集 / 削除ダイアログの開閉状態を1つだけ持つモジュールストア
 * 利用元: PlaylistEditDialogHost（唯一の描画者）/ サイドバー・カードメニュー・キューパネルの各導線
 * 依存: なし
 * 注意: **ダイアログをメニューの中に置いてはいけない**。Radix の ContextMenuContent /
 *       DropdownMenuContent は閉じるとアンマウントされるため、メニュー項目から開いた
 *       モーダルが即座に消える。仮想リスト（VirtuosoGrid）のカードも同様。
 *       そこで状態だけをここに持ち、AppLayout 直下の単一ホストが描画する
 *       （contentListDialogStore と同じ形）。
 */

export type PlaylistDialogState =
  | { mode: 'closed' }
  /** 新規作成。items があれば作成直後にその項目を入れる（カードメニュー・キュー保存から） */
  | { mode: 'create'; items: PlaylistItemInput[]; suggestedName?: string }
  | { mode: 'edit'; playlistId: number }
  | { mode: 'delete'; playlistId: number };

let listeners = new Set<() => void>();
let value: PlaylistDialogState = { mode: 'closed' };

function emit(): void {
  for (const l of listeners) l();
}

export function subscribePlaylistDialog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPlaylistDialogState(): PlaylistDialogState {
  return value;
}

/** 新規作成ダイアログを開く。items を渡すと作成後にその項目を入れる */
export function openCreatePlaylistDialog(
  items: PlaylistItemInput[] = [],
  suggestedName?: string
): void {
  value = { mode: 'create', items, suggestedName };
  emit();
}

export function openEditPlaylistDialog(playlistId: number): void {
  value = { mode: 'edit', playlistId };
  emit();
}

export function openDeletePlaylistDialog(playlistId: number): void {
  value = { mode: 'delete', playlistId };
  emit();
}

export function closePlaylistDialog(): void {
  if (value.mode === 'closed') return;
  value = { mode: 'closed' };
  emit();
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetPlaylistDialogForTest(): void {
  listeners = new Set();
  value = { mode: 'closed' };
}
