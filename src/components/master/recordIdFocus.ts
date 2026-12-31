/** 編集ダイアログの見出しにある ID のボタンの目印 */
export const RECORD_ID_ATTR = 'data-record-id';

/**
 * ダイアログを開いたときの最初のフォーカスで、ID のボタンだけを飛ばす（`UnifiedModal` の `onOpenAutoFocus` へ渡す）。
 *
 * ID は見出しにあるので、何もしないと最初のフォーカスが入力欄でなく ID に当たる。行き先を自分で選ぶと Radix の
 * 選び方（文字の全選択・隠れた要素の除外）を写すことになるので、Radix が探す間だけ候補から外して任せる。
 * このイベントは同期で配られ、直後に Radix が探し終えるので、microtask で戻せば Tab では届く
 */
export function skipRecordIdOnOpen(event: Event): void {
  const container = event.currentTarget;
  if (!(container instanceof HTMLElement)) return;
  const button = container.querySelector<HTMLElement>(`[${RECORD_ID_ATTR}]`);
  if (!button) return;
  button.tabIndex = -1;
  queueMicrotask(() => button.removeAttribute('tabindex'));
}
