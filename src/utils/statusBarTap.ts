/**
 * iOS のステータスバータップの検知。
 *
 * iOS はステータスバーをタップすると window（文書全体）のスクロールだけを先頭へ戻す。
 * 本文は内側の `#main-scroll-container` でスクロールするため、window を 1px だけ下げて止めておき、
 * それが 0 へ戻ったのを「タップされた」とみなして内側を先頭へ戻す（→ useStatusBarScrollToTop）。
 *
 * ただし window はタップ以外でも 0 へ動く。ここではそれを見分ける。
 * ステータスバーのタップはページへタッチイベントを送らないので、指の有無で切り分けられる。
 */

/**
 * 指を離してからこの時間内の 0 は、ヘッダーなどを引いた操作の続きとして無視する。
 * 引いた分の 0 はほぼ指が触れている間に来るので短くてよい。長くすると、はじいた直後の
 * タップが効かない（800ms では「2 回目以降が効かない」と言われた）
 */
export const TOUCH_SETTLE_MS = 200;

export interface StatusBarTapInput {
  /** window.scrollY */
  scrollY: number;
  /** 指が画面に触れているか */
  touching: boolean;
  /** 最後に指を離してからの経過ミリ秒 */
  msSinceTouchEnd: number;
  /** 入力欄にフォーカスがあるか（キーボードの出し入れで window が動く） */
  inputFocused: boolean;
  /** 先頭へ戻している最中か（戻り途中の 0 を二重に数えない） */
  restoring: boolean;
}

export function shouldTreatAsStatusBarTap(input: StatusBarTapInput): boolean {
  if (input.scrollY > 0) return false;
  if (input.touching || input.msSinceTouchEnd < TOUCH_SETTLE_MS) return false;
  return !input.inputFocused && !input.restoring;
}
