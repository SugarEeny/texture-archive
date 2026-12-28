/**
 * 責務: マイリストの作成 / 編集ダイアログの開閉状態を1つだけ持つモジュールストア
 * 利用元: ContentListEditDialogHost（唯一の描画者）/ カード・サイドバー・詳細・ビューアーの各導線
 * 依存: なし
 * 注意: **ダイアログをメニューの中に置いてはいけない**。Radix の ContextMenuContent は
 *       閉じるとアンマウントされるため、メニュー項目から開いたモーダルが即座に消える。
 *       仮想リスト（VirtuosoGrid）のカードも同様にアンマウントされ得る。
 *       そこで状態だけをここに持ち、AppLayout 直下の単一ホストが描画する
 *       （contentsListTotalCountStore と同じ形）。
 */

export type ContentListDialogState =
  | { mode: 'closed' }
  /** 新規作成。contentIds があれば作成直後にその作品を入れる */
  | { mode: 'create'; contentIds: number[] }
  | { mode: 'edit'; listId: number };

let listeners = new Set<() => void>();
let value: ContentListDialogState = { mode: 'closed' };

function emit(): void {
  for (const l of listeners) l();
}

export function subscribeContentListDialog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getContentListDialogState(): ContentListDialogState {
  return value;
}

/** 新規作成ダイアログを開く。contentIds を渡すと作成後にその作品を入れる */
export function openCreateContentListDialog(contentIds: number[] = []): void {
  value = { mode: 'create', contentIds };
  emit();
}

export function openEditContentListDialog(listId: number): void {
  value = { mode: 'edit', listId };
  emit();
}

export function closeContentListDialog(): void {
  if (value.mode === 'closed') return;
  value = { mode: 'closed' };
  emit();
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetContentListDialogForTest(): void {
  listeners = new Set();
  value = { mode: 'closed' };
}
