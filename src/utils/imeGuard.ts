/**
 * 責務: IME（日本語入力）由来のキーイベントを「確定操作」から除外するための共通判定。
 * 利用元: SearchInput / useOverlayNavigation ほか Enter で確定する全ての入力欄。
 * 注意: `e.isComposing` 単体では変換確定の Enter を弾けない。ブラウザで発火順が違うため:
 *         Chrome/Firefox … keydown(isComposing=true, keyCode=229) → compositionend
 *         Safari(WebKit) … compositionend → keydown(isComposing=false, keyCode=13)
 *       Safari では確定 Enter が「ただの Enter」として届くので、compositionend 直後の
 *       短時間も IME 由来として扱う（両者は同一の入力処理から連続で配られる）。
 */

import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

/** compositionend 直後を確定 Enter とみなす時間窓。人間が意図的に押す2回目の Enter とは十分に離れる */
const COMMIT_GUARD_MS = 60;

let composing = false;
let compositionEndedAt = Number.NEGATIVE_INFINITY;

if (typeof document !== 'undefined') {
  // composition イベントは bubble するため document 1箇所で全ての入力欄をカバーできる
  document.addEventListener(
    'compositionstart',
    () => {
      composing = true;
    },
    { capture: true }
  );
  document.addEventListener(
    'compositionend',
    () => {
      composing = false;
      compositionEndedAt = performance.now();
    },
    { capture: true }
  );
}

/** IME 由来（変換中 / 変換確定直後）のキーイベントなら true */
export function isImeKeyEvent(e: KeyboardEvent | ReactKeyboardEvent): boolean {
  const native = 'nativeEvent' in e ? e.nativeEvent : e;
  // keyCode 229 は「IME が処理中」を示す互換シグナル
  if (composing || native.isComposing || native.keyCode === 229) return true;
  return performance.now() - compositionEndedAt < COMMIT_GUARD_MS;
}

/** テスト専用: モジュールレベルの合成状態をリセットする */
export function resetImeGuardForTest(): void {
  composing = false;
  compositionEndedAt = Number.NEGATIVE_INFINITY;
}
