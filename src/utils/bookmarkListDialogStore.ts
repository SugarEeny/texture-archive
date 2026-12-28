/**
 * 責務: ブックマークリストの作成 / 編集 / 削除ダイアログの開閉状態を1つだけ持つモジュールストア
 * 利用元: BookmarkListDialogHost（唯一の描画者）/ サイドバー節（後続でブックマーク追加メニュー等）
 * 依存: なし
 * 注意: **ダイアログをメニューの中に置いてはいけない**（Radix のメニューは閉じるとアンマウントされ、
 *       開いたモーダルが即座に消える）。状態だけをここに持ち、AppProviders の単一ホストが描画する
 *       （playlistDialogStore と同じ形）。
 */

export type BookmarkListDialogState =
  | { mode: 'closed' }
  | { mode: 'create' }
  | { mode: 'edit'; listId: number }
  | { mode: 'delete'; listId: number };

let listeners = new Set<() => void>();
let value: BookmarkListDialogState = { mode: 'closed' };

function emit(): void {
  for (const l of listeners) l();
}

function set(next: BookmarkListDialogState): void {
  value = next;
  emit();
}

export function subscribeBookmarkListDialog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBookmarkListDialogState(): BookmarkListDialogState {
  return value;
}

export function openCreateBookmarkListDialog(): void {
  set({ mode: 'create' });
}

export function openEditBookmarkListDialog(listId: number): void {
  set({ mode: 'edit', listId });
}

export function openDeleteBookmarkListDialog(listId: number): void {
  set({ mode: 'delete', listId });
}

export function closeBookmarkListDialog(): void {
  if (value.mode === 'closed') return;
  set({ mode: 'closed' });
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetBookmarkListDialogForTest(): void {
  listeners = new Set();
  value = { mode: 'closed' };
}
