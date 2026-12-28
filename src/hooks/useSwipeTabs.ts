/**
 * 責務: タッチ（touch / pen）の横スワイプでタブを 1 つ切り替える。指追従はトラック要素の
 *       style.transform へ直接書き（再レンダーしない）、離した時は transition で確定位置へ動かし、
 *       終わったら onChange で確定してから transform を戻す。スワイプ直後の合成 click を 1 回だけ捨てる。
 * 利用元: SwipeTabPanels（ViewerListModal のタブ切り替え）
 * 依存: gestureCore（TAP_THRESHOLD）/ utils/tabSwipe（判定・ラバーバンド・除外）
 * 注意:
 *   - 動きは useCardVariantCarousel と同じ（軸固定は TAP_THRESHOLD 超えで 1 回・横なら非パッシブ
 *     touchmove で preventDefault して縦スクロールを止める・縦なら何もしない・mouse は無視）。
 *     違いはドラッグ量を state に載せず DOM へ直接書く点（useDocumentSwipe と同方式）。
 *   - トラックは SwipeTabPanels の「前・今・次」3 枠。基準位置は translateX(-100%)。attachTrack の
 *     attach 時にこの基準へ初期化する。確定は DOM リセット → flushSync(onChange) の順で同じタスクに
 *     収め、切り替わる瞬間のジャンプを防ぐ。
 *   - 購読対象は RefObject でなく素の要素 el（callback ref → state で渡す。本文ロード中など
 *     未マウントの間に RefObject で購読すると二度と張られない。useDocumentSwipe の JSDoc 参照）。
 *   - 抑止フラグは次の pointerdown で解除する（click を合成しない端末で次のタップを飲まないため）。
 *     ボタンの上から始めても除外しない代わりに、この click 抑止で誤操作を防ぐ。
 *   - isDragging は横軸が固定された時に true、確定 / 復帰アニメの完了で false（state 更新は各 1 回）。
 *     SwipeTabPanels はこれが true の間だけ隣の枠を描く。
 *   - optsRef を毎レンダー更新し effect 依存は [el] のみ（index 変化で購読を貼り直さない）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { TAP_THRESHOLD } from './viewer/gestureCore';
import { followTabDrag, isTabSwipeExcludedTarget, resolveTabSwipe } from '../utils/tabSwipe';

/** 確定 / 復帰アニメの時間 */
export const TAB_SWIPE_SNAP_MS = 180;
const BASE_TRANSFORM = 'translateX(-100%)';

export interface SwipeTabsOptions {
  /** 購読対象（スワイプを受ける外側の要素）。未マウントなら null */
  el: HTMLElement | null;
  enabled: boolean;
  index: number;
  count: number;
  onChange: (nextIndex: number) => void;
}

export interface SwipeTabsApi {
  /** 3 枠トラックの callback ref。ドラッグ量はこの要素の transform へ直接書かれる */
  attachTrack: (el: HTMLElement | null) => void;
  /** スワイプ由来の合成 click なら true を 1 回だけ返す */
  consumeSuppressedClick: () => boolean;
  /** 横軸が固定されてから確定 / 復帰が終わるまで true（隣の枠を描くかの判断に使う） */
  isDragging: boolean;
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

export function useSwipeTabs(options: SwipeTabsOptions): SwipeTabsApi {
  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });
  const trackRef = useRef<HTMLElement | null>(null);
  const suppressClickRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

  const attachTrack = useCallback((track: HTMLElement | null) => {
    trackRef.current = track;
    if (!track) return;
    track.style.transition = 'none';
    track.style.transform = BASE_TRANSFORM;
  }, []);

  const { el } = options;

  useEffect(() => {
    if (!el) return;
    let gesture: Gesture | null = null;
    let timer: number | null = null;

    const write = (offset: string, animate: boolean) => {
      const track = trackRef.current;
      if (!track) return;
      track.style.transition = animate ? `transform ${TAB_SWIPE_SNAP_MS}ms ease-out` : 'none';
      track.style.transform = `translateX(${offset})`;
    };
    const clearTimer = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
    };

    const onDown = (e: PointerEvent) => {
      suppressClickRef.current = false;
      const o = optsRef.current;
      gesture = null;
      if (!o.enabled || o.count <= 1 || timer !== null || e.pointerType === 'mouse') return;
      if (isTabSwipeExcludedTarget(e.target, el, e.clientX, window.innerWidth)) return;
      // 左スワイプで操作を出す行（SwipeActionRow）の上はその行に任せる。
      // data-no-tab-swipe を行に付けると行自身の除外判定にも当たってしまうため、別の目印で見る
      if (e.target instanceof Element && e.target.closest('[data-swipe-row]')) return;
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
      if (!g || e.pointerId !== g.pointerId) return;
      const dx = e.clientX - g.x;
      if (!g.axis) {
        const dy = e.clientY - g.y;
        if (Math.hypot(dx, dy) <= TAP_THRESHOLD) return;
        g.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
        if (g.axis === 'horizontal') setIsDragging(true);
      }
      if (g.axis !== 'horizontal') return;
      const { index, count } = optsRef.current;
      write(`calc(-100% + ${followTabDrag(dx, index, count)}px)`, false);
    };

    const settle = (nextIndex: number | null) => {
      write(
        nextIndex === null ? '-100%' : nextIndex > optsRef.current.index ? '-200%' : '0%',
        true
      );
      clearTimer();
      timer = window.setTimeout(() => {
        timer = null;
        // DOM リセット → 確定を同じタスクで行い、切り替わる瞬間のジャンプを防ぐ
        flushSync(() => {
          write('-100%', false);
          if (nextIndex !== null) optsRef.current.onChange(nextIndex);
          setIsDragging(false);
        });
      }, TAB_SWIPE_SNAP_MS);
    };

    const onUp = (e: PointerEvent) => {
      const g = gesture;
      if (!g || e.pointerId !== g.pointerId) return;
      gesture = null;
      if (g.axis !== 'horizontal') return;
      const { index, count } = optsRef.current;
      const dir =
        e.type === 'pointercancel'
          ? null
          : resolveTabSwipe(e.clientX - g.x, Date.now() - g.time, g.width);
      const next = dir === 'next' ? index + 1 : dir === 'prev' ? index - 1 : null;
      const valid = next !== null && next >= 0 && next < count;
      if (valid) suppressClickRef.current = true;
      settle(valid ? next : null);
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
      clearTimer();
    };
  }, [el]);

  const consumeSuppressedClick = useCallback((): boolean => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }, []);

  return { attachTrack, consumeSuppressedClick, isDragging };
}
