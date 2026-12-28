/**
 * 責務: iOS のステータスバータップで本文のスクロール容器を先頭へ戻す。
 * 利用元: AppLayout（el = #main-scroll-container。iOS WebKit かつビューアー以外で有効）
 * 依存: utils/statusBarTap（window が 0 へ戻ったのをタップとみなすかの判定）
 * 注意:
 *   - iOS のステータスバータップは window（文書全体）しか先頭へ戻さない。本文は内側の容器で
 *     スクロールするので、有効な間は <html> に STATUS_BAR_PARK_CLASS を付けて文書を 1px だけ
 *     スクロールできる高さにし（index.css。外枠は fixed なので見た目は動かない）、window を
 *     1px 下げて待つ。タップで iOS が window を 0 へ戻したら、容器を滑らかに先頭へ戻す。
 *   - 1px へ戻すのは容器が止まり、さらに window の scroll が STATUS_BAR_PARK_SETTLE_MS 静まってから。
 *     すぐ戻すと iOS の戻るアニメとぶつかって容器が途中で止まり、さらにアニメに 0 へ引き戻されて
 *     0 のまま終わると、文書が動けず次のタップが効かなくなった（シミュレーターで確認）。
 *     戻した後も 0 のままなら MAX_PARK_RETRIES 回まで戻し直す。
 *   - ヘッダーなどスクロールしない所を下へ引いても window は 0 になる。ステータスバーのタップは
 *     タッチイベントを送らないので、指の有無で切り分ける。引いた後も静まってから 1px へ戻す。
 *   - 戻す先は「最後に縦へスクロールした領域」。多くのページ（マスタ一覧・統計・取り込み等）は
 *     外枠でなく自分の中の overflow 領域でスクロールするため。document の scroll を capture で受けて
 *     scrollTop > 0 の要素だけ覚える（横だけのカルーセルは拾わない）。画面から外れているか既に
 *     先頭なら外枠 el を戻す。
 *   - 時刻は Date.now（テストの偽タイマーで進められるように）。
 */
import { useEffect } from 'react';
import { shouldTreatAsStatusBarTap } from '../utils/statusBarTap';

/** 有効な間 <html> に付ける目印（index.css が文書を 1px 高くする） */
export const STATUS_BAR_PARK_CLASS = 'ta-statusbar-park';

/** 容器の scrollend が来ないときに 1px へ戻すまでの時間 */
export const STATUS_BAR_RESTORE_TIMEOUT_MS = 1000;

/** window の scroll がこの時間静まってから 1px へ戻す（戻した後の確かめもこの間隔） */
export const STATUS_BAR_PARK_SETTLE_MS = 300;

const PARK_Y = 1;
const MAX_PARK_RETRIES = 3;

export interface StatusBarScrollToTopOptions {
  /** 本文のスクロール容器。未マウントなら null */
  el: HTMLElement | null;
  enabled: boolean;
}

function isInputFocused(): boolean {
  const a = document.activeElement;
  if (!(a instanceof HTMLElement)) return false;
  return a.matches('input, textarea, select') || a.isContentEditable;
}

export function useStatusBarScrollToTop({ el, enabled }: StatusBarScrollToTopOptions): void {
  useEffect(() => {
    if (!enabled || !el) return;
    const root = document.documentElement;
    let touching = 0;
    let lastTouchEnd = -Infinity;
    let restoring = false;
    let parkRetries = 0;
    let parkTimer: ReturnType<typeof setTimeout> | undefined;
    let restoreTimer: ReturnType<typeof setTimeout> | undefined;
    let lastScrolled: HTMLElement | null = null;
    let restoreTarget: HTMLElement = el;

    const park = () => {
      if (touching > 0 || restoring || isInputFocused()) return;
      if (window.scrollY >= PARK_Y) return;
      window.scrollTo(0, PARK_Y);
      // iOS のアニメ中だと scrollTo が飲み込まれることがあるので、少し後で確かめ直す
      if (parkRetries < MAX_PARK_RETRIES) {
        parkRetries += 1;
        parkTimer = setTimeout(park, STATUS_BAR_PARK_SETTLE_MS);
      }
    };
    /** window の scroll が静まってから 1px へ戻す（呼ばれるたびに待ち直す） */
    const parkWhenSettled = () => {
      clearTimeout(parkTimer);
      parkRetries = 0;
      parkTimer = setTimeout(park, STATUS_BAR_PARK_SETTLE_MS);
    };
    const finishRestore = () => {
      clearTimeout(restoreTimer);
      restoreTarget.removeEventListener('scrollend', finishRestore);
      restoring = false;
      parkWhenSettled();
    };

    const onScroll = () => {
      const isTap = shouldTreatAsStatusBarTap({
        scrollY: window.scrollY,
        touching: touching > 0,
        msSinceTouchEnd: Date.now() - lastTouchEnd,
        inputFocused: isInputFocused(),
        restoring
      });
      if (!isTap) {
        // 引いた後などで 0 に残ったら静まってから戻す（指が触れている間は touchend が受け持つ）
        if (window.scrollY < PARK_Y && touching === 0 && !restoring) parkWhenSettled();
        return;
      }
      restoring = true;
      restoreTarget = pickTarget();
      if (restoreTarget.scrollTop <= 0) {
        finishRestore();
        return;
      }
      restoreTarget.addEventListener('scrollend', finishRestore);
      restoreTimer = setTimeout(finishRestore, STATUS_BAR_RESTORE_TIMEOUT_MS);
      restoreTarget.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const pickTarget = (): HTMLElement =>
      lastScrolled && lastScrolled.isConnected && lastScrolled.scrollTop > 0 ? lastScrolled : el;
    const onAnyScroll = (e: Event) => {
      const t = e.target;
      if (t instanceof HTMLElement && t.scrollTop > 0) lastScrolled = t;
    };
    const onTouchStart = () => {
      touching += 1;
    };
    const onTouchEnd = () => {
      touching = Math.max(0, touching - 1);
      lastTouchEnd = Date.now();
      parkWhenSettled();
    };
    const onFocusOut = () => parkWhenSettled();

    const passive = { passive: true, capture: true } as const;
    root.classList.add(STATUS_BAR_PARK_CLASS);
    park();
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('scroll', onAnyScroll, passive);
    window.addEventListener('touchstart', onTouchStart, passive);
    window.addEventListener('touchend', onTouchEnd, passive);
    window.addEventListener('touchcancel', onTouchEnd, passive);
    window.addEventListener('focusout', onFocusOut);
    return () => {
      clearTimeout(parkTimer);
      clearTimeout(restoreTimer);
      restoreTarget.removeEventListener('scrollend', finishRestore);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('scroll', onAnyScroll, passive);
      window.removeEventListener('touchstart', onTouchStart, passive);
      window.removeEventListener('touchend', onTouchEnd, passive);
      window.removeEventListener('touchcancel', onTouchEnd, passive);
      window.removeEventListener('focusout', onFocusOut);
      root.classList.remove(STATUS_BAR_PARK_CLASS);
      window.scrollTo(0, 0);
    };
  }, [el, enabled]);
}
