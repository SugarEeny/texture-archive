/**
 * 責務: スクロール容器の先頭から下へ引っ張る操作（pull-to-refresh）を検出し、中身の要素を
 *       style.transform で下へずらして追従させる。離した時に越えていれば onRefresh を呼んで
 *       止め位置で待ち、越えていなければ transition で 0 へ戻す。
 * 利用元: AppLayout（本文ごと下げる案 B。PullToRefreshIndicator に phase を渡す）
 * 依存: gestureCore（TAP_THRESHOLD）/ utils/pullToRefresh（計算・開始判定）
 * 注意:
 *   - 購読対象は素の要素 el（useSwipeTabs と同じ。callback ref → state で渡す）。effect の依存は
 *     [el, enabled] のみで、onRefresh は ref 経由で最新を読む。
 *   - touchstart は passive（canStartPull が通った時だけ開始点を覚える）。touchmove は non-passive で、
 *     TAP_THRESHOLD を越えた最初の 1 回で向きを決め、|dy| > |dx| かつ dy > 0 の時だけ引っ張りとして
 *     確定する（それ以外はその接触の間は何もしない）。確定後は preventDefault する。
 *   - ずれ量は state に載せず DOM へ直接書く。phase は resolvePullPhase の値が変わった時だけ更新する。
 *   - transform は触れている間と戻るアニメの間だけ付け、終わったら必ず外す（fixed 要素の基準が
 *     変わるため）。refreshing の間は止め位置の transform を保つ（更新が終わって idle へ戻すのは呼び出し側の再読み込み任せ）。
 *   - getBlockedMessage は引っ張りが確定した瞬間に 1 回だけ呼ぶ。文言があればその接触の間は
 *     追従しつつ phase を 'blocked' に固定し、離しても onRefresh を呼ばず 0 へ戻す（blockedMessage は idle で null）。
 *   - el に overscroll-behavior-y: contain が効いている必要がある（配線側で class を付ける）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { TAP_THRESHOLD } from './viewer/gestureCore';
import {
  PULL_REFRESH_HOLD_PX,
  canStartPull,
  pullOffset,
  resolvePullPhase,
  type PullPhase
} from '../utils/pullToRefresh';

/** 戻る / 止め位置へ動くアニメの時間 */
export const PULL_REFRESH_SNAP_MS = 200;

export interface PullToRefreshOptions {
  /** スクロール容器。未マウントなら null */
  el: HTMLElement | null;
  enabled: boolean;
  onRefresh: () => void;
  /** 更新を止める文言（止めないなら null）。引っ張り確定時に 1 回だけ呼ぶ */
  getBlockedMessage?: () => string | null;
}

export interface PullToRefreshApi {
  phase: PullPhase;
  /** phase が 'blocked' の間に見せる文言 */
  blockedMessage: string | null;
  /** ずらす中身の callback ref */
  attachContent: (node: HTMLElement | null) => void;
}

type Axis = 'pull' | 'ignore' | null;

interface Gesture {
  x: number;
  y: number;
  axis: Axis;
  offset: number;
  blocked: boolean;
  checked: boolean;
}

export function usePullToRefresh(options: PullToRefreshOptions): PullToRefreshApi {
  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });
  const contentRef = useRef<HTMLElement | null>(null);
  const phaseRef = useRef<PullPhase>('idle');
  const [phase, setPhaseState] = useState<PullPhase>('idle');

  const [blockedMessage, setBlockedMessage] = useState<string | null>(null);

  const setPhase = useCallback((next: PullPhase) => {
    if (phaseRef.current === next) return;
    phaseRef.current = next;
    setPhaseState(next);
    if (next === 'idle') setBlockedMessage(null);
  }, []);

  const attachContent = useCallback((node: HTMLElement | null) => {
    contentRef.current = node;
  }, []);

  const { el, enabled } = options;

  useEffect(() => {
    if (!el || !enabled) return;
    let gesture: Gesture | null = null;
    let timer: number | null = null;

    const clearTimer = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
    };
    const clearTransform = () => {
      const c = contentRef.current;
      if (!c) return;
      c.style.transform = '';
      c.style.transition = '';
    };
    const write = (offset: number, animate: boolean) => {
      const c = contentRef.current;
      if (!c) return;
      c.style.transition = animate ? `transform ${PULL_REFRESH_SNAP_MS}ms ease-out` : 'none';
      c.style.transform = `translateY(${offset}px)`;
    };
    const finishReturn = () => {
      clearTimer();
      clearTransform();
      setPhase('idle');
    };

    const onStart = (e: TouchEvent) => {
      gesture = null;
      if (phaseRef.current === 'refreshing' || e.touches.length !== 1) return;
      if (!canStartPull(e.target, el)) return;
      clearTimer();
      clearTransform();
      setPhase('idle');
      const t = e.touches[0];
      gesture = {
        x: t.clientX,
        y: t.clientY,
        axis: null,
        offset: 0,
        blocked: false,
        checked: false
      };
    };

    const onMove = (e: TouchEvent) => {
      const g = gesture;
      if (!g || e.touches.length === 0) return;
      const t = e.touches[0];
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (!g.axis) {
        if (Math.hypot(dx, dy) <= TAP_THRESHOLD) return;
        g.axis = Math.abs(dy) > Math.abs(dx) && dy > 0 ? 'pull' : 'ignore';
      }
      if (g.axis !== 'pull') return;
      if (e.cancelable) e.preventDefault();
      if (!g.blocked && !g.checked) {
        g.checked = true;
        const msg = optsRef.current.getBlockedMessage?.() ?? null;
        if (msg) {
          g.blocked = true;
          setBlockedMessage(msg);
        }
      }
      g.offset = pullOffset(dy);
      write(g.offset, false);
      setPhase(g.blocked ? 'blocked' : resolvePullPhase(g.offset));
    };

    const onEnd = () => {
      const g = gesture;
      gesture = null;
      if (!g || g.axis !== 'pull') return;
      if (!g.blocked && resolvePullPhase(g.offset) === 'armed') {
        write(PULL_REFRESH_HOLD_PX, true);
        setPhase('refreshing');
        optsRef.current.onRefresh();
        return;
      }
      write(0, true);
      clearTimer();
      timer = window.setTimeout(finishReturn, PULL_REFRESH_SNAP_MS + 50);
    };

    const onTransitionEnd = (e: TransitionEvent) => {
      if (timer === null || e.target !== contentRef.current) return;
      finishReturn();
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    el.addEventListener('transitionend', onTransitionEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('transitionend', onTransitionEnd);
      clearTimer();
      clearTransform();
      phaseRef.current = 'idle';
      setPhaseState('idle');
    };
  }, [el, enabled, setPhase]);

  return { phase, blockedMessage, attachContent };
}
