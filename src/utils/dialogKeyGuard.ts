/**
 * 責務: ビューアーのキー操作（Esc で閉じる・Space で再生 など）を、ダイアログが開いている間は
 *       止めるための共通判定。各ビューアーが「開いているモーダルを数えて渡す」配線を忘れても
 *       効くよう、DOM のダイアログ（UnifiedModal = Radix Dialog は role=dialog）で判定する。
 * 利用元: useViewerKeyboard / useVideoKeyboard / useDocumentKeyboard / useDiffStrip / ArticleViewerBody
 * 注意:
 *   - 押した要素がダイアログの中か、を先に見る。Esc で閉じるとき Radix は document capture で
 *     閉じ、React の反映（要素の削除）が window の bubble リスナーより先に走ることがあるため、
 *     「今 DOM にあるか」だけだと閉じた Esc がビューアーまで届いてしまう。
 *   - フォーカスがダイアログの外（body 等）にあっても、開いていれば止める。
 *   - 閉じるアニメーション中もダイアログは DOM に残るので、その間のキーも止まる（意図どおり）。
 */
const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"]';

export function isDialogKeyEvent(e: KeyboardEvent): boolean {
  const target = e.target;
  if (target instanceof Element && target.closest(DIALOG_SELECTOR)) return true;
  return document.querySelector(DIALOG_SELECTOR) != null;
}
