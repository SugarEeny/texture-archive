/**
 * 責務: ヘッダー中央枠（検索欄 / パンくず / ミニプレイヤー）の表示切り替えを、SP の横スワイプ
 *       （touch / pen）と PC のホイール（mouse）でも行えるようにする。向きは左スワイプ・ホイール下 =
 *       onNext（右端ボタンと同じ向き）、右スワイプ・ホイール上 = onPrev。指追従や見た目の変化は無く、
 *       離した時に resolveTabSwipe で判定して切り替えるだけ。切り替えた直後の合成 click は 1 回だけ捨てる。
 * 利用元: AppHeaderCenter（/contents・/trash）/ HeaderLocationSlot（他ページ SP）
 * 依存: gestureCore（TAP_THRESHOLD）/ utils/tabSwipe（判定・除外）/ viewer/viewerZoomConstants（SCROLL_NAV_COOLDOWN_MS）
 * 注意:
 *   - 軸固定・touchmove の preventDefault・click 抑止は useSwipeTabs と同じ作り（縦なら何もしない・mouse は無視）。
 *   - 入力欄はフォーカス中の時だけスワイプ対象外（inputOnlyWhenFocused）。フォーカスの無い検索欄の上から
 *     始めても切り替える。設定画面などの既存利用元の除外判定は変えない。
 *   - ホイールは enabled の間だけ非パッシブで購読し、常に preventDefault する。縦横は |deltaX| と |deltaY| の
 *     大きい方の符号で判定し、切り替え後 SCROLL_NAV_COOLDOWN_MS は無視する（間引き中も preventDefault）。
 *   - 購読対象は RefObject でなく素の要素 el（callback ref → state）。onNext / onPrev は ref 経由で最新を呼ぶ。
 *   - 抑止フラグは次の pointerdown で解除する（click を合成しない端末で次のタップを飲まないため）。
 */
import { useCallback, useEffect, useRef } from 'react';
import { TAP_THRESHOLD } from './viewer/gestureCore';
import { SCROLL_NAV_COOLDOWN_MS } from './viewer/viewerZoomConstants';
import { isTabSwipeExcludedTarget, resolveTabSwipe } from '../utils/tabSwipe';

export interface HeaderViewGestureOptions {
  /** 購読対象（中央枠の外側の要素）。未マウントなら null */
  el: HTMLElement | null;
  /** 切り替え先があり、選択モード中でない時だけ true */
  enabled: boolean;
  onNext: () => void;
  onPrev: () => void;
}

type Axis = 'horizontal' | 'vertical' | null;

interface Gesture {
  pointerId: number;
  x: number;
  y: number;
  time: number;
  width: number;
  axis: Axis;
}

export function useHeaderViewGesture(options: HeaderViewGestureOptions): {
  /** スワイプ由来の合成 click なら true を 1 回だけ返す */
  consumeSuppressedClick: () => boolean;
} {
  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });
  const suppressClickRef = useRef(false);
  const { el, enabled } = options;

  useEffect(() => {
    if (!el || !enabled) return;
    let gesture: Gesture | null = null;

    const onDown = (e: PointerEvent) => {
      suppressClickRef.current = false;
      gesture = null;
      if (e.pointerType === 'mouse') return;
      if (
        isTabSwipeExcludedTarget(e.target, el, e.clientX, window.innerWidth, {
          inputOnlyWhenFocused: true
        })
      ) {
        return;
      }
      gesture = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: Date.now(),
        width: el.getBoundingClientRect().width,
        axis: null
      };
    };

    const onMove = (e: PointerEvent) => {
      const g = gesture;
      if (!g || g.axis || e.pointerId !== g.pointerId) return;
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (Math.hypot(dx, dy) <= TAP_THRESHOLD) return;
      g.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    };

    const onUp = (e: PointerEvent) => {
      const g = gesture;
      if (!g || e.pointerId !== g.pointerId) return;
      gesture = null;
      if (g.axis !== 'horizontal' || e.type === 'pointercancel') return;
      const dir = resolveTabSwipe(e.clientX - g.x, Date.now() - g.time, g.width);
      if (!dir) return;
      suppressClickRef.current = true;
      if (dir === 'next') optsRef.current.onNext();
      else optsRef.current.onPrev();
    };

    const onTouchMove = (e: TouchEvent) => {
      if (gesture?.axis === 'horizontal') e.preventDefault();
    };

    el.addEventListener('pointerdown', onDown, { capture: true });
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', onDown, { capture: true });
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('touchmove', onTouchMove);
    };
  }, [el, enabled]);

  useEffect(() => {
    if (!el || !enabled) return;
    let cooling = false;
    let timer: number | null = null;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (cooling) return;
      // 実際に値が入っている軸（絶対値の大きい方）で向きを決める
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta === 0) return;
      cooling = true;
      timer = window.setTimeout(() => {
        cooling = false;
        timer = null;
      }, SCROLL_NAV_COOLDOWN_MS);
      if (delta > 0) optsRef.current.onNext();
      else optsRef.current.onPrev();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [el, enabled]);

  const consumeSuppressedClick = useCallback((): boolean => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }, []);

  return { consumeSuppressedClick };
}
