/**
 * 責務: タッチの左スワイプで行の右端に操作ボタン列を出す。ドラッグ中の幅はボタン列要素の
 *       style.width へ直接書き（再レンダーしない）、離した時は短い transition で目標幅へ動かす。
 * 利用元: SwipeActionRow（作品追加 / 編集画面のファイル行）
 * 依存: utils/rowSwipe（判定）/ utils/tabSwipe（除外判定）/ rowSwipeOpenStore（開いている行は 1 つ）
 * 注意:
 *   - 開閉の正は rowSwipeOpenStore。isOpen が変わったら effect で幅を書く（他の行が開いて自分が
 *     閉じた時も同じ経路）。ドラッグの結果はストアへ書くだけで、幅は離した時にも直接書く。
 *   - 購読対象は callback ref → state の素の要素（RefObject 購読は後から来た要素を拾えない）。
 *   - click 抑止の 3 経路: (1) 横に確定したジェスチャの直後 (2) 開いている自分の行（ボタン列の外）を
 *     押して閉じた時 (3) 開いている別行を閉じたタップがこの行の上だった時。(1)(2) は行ごとの ref、
 *     (3) はモジュール変数に「閉じた pointerdown イベント」を覚え、同じイベントの間だけ有効にする。
 *     どれも onClickCapture で 1 回消費し、次の pointerdown で解除する。
 *   - 行幅は pointerdown 時に offsetWidth で測る（transform に左右されない回転前の幅。jsdom は 0 →
 *     引ききりしない）。mouse は無視する。
 *   - rotation=90（ビューアーの CSS 擬似回転）では指の移動量を toLocalDelta で見た目の向きへ直す
 *     （見た目の左 = 画面の上）。画面端の除外は物理的な端の話なので clientX のまま見る。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import {
  ROW_SWIPE_ACTION_WIDTH,
  resolveRowSwipeAxis,
  resolveRowSwipeRelease,
  rowSwipeVisibleWidth,
  type RowSwipeAxis
} from '../utils/rowSwipe';
import { isTabSwipeExcludedTarget } from '../utils/tabSwipe';
import { toLocalDelta, type ViewerRotation } from './viewer/viewerRotation';
import {
  closeRowSwipe,
  getOpenRowSwipeId,
  openRowSwipe,
  useIsRowSwipeOpen
} from './rowSwipeOpenStore';

const SNAP_MS = 150;

/** (3) 別行を閉じたタップのイベント。同じ pointerdown の間だけ次の click を捨てる */
let swallowSource: Event | null = null;

export interface RowSwipeOptions {
  id: string;
  enabled: boolean;
  /** 操作ボタンの個数（ボタン列の全幅 = 個数 × 44px） */
  actionCount: number;
  /** 引ききりで離した時に呼ぶ（先頭ボタンの実行）。省略すると引ききりしない */
  fullSwipe?: () => void;
  /** ビューアーの CSS 擬似回転。既定 0 */
  rotation?: ViewerRotation;
}

export interface RowSwipeApi {
  rowRef: (el: HTMLElement | null) => void;
  stripRef: (el: HTMLElement | null) => void;
  isOpen: boolean;
  close: () => void;
  onClickCapture: (e: ReactMouseEvent) => void;
}

interface Gesture {
  pointerId: number;
  x: number;
  y: number;
  time: number;
  rowWidth: number;
  startWidth: number;
  axis: RowSwipeAxis | null;
}

export function useRowSwipe(options: RowSwipeOptions): RowSwipeApi {
  const { id, enabled, actionCount } = options;
  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });
  const [rowEl, setRowEl] = useState<HTMLElement | null>(null);
  const [stripEl, setStripEl] = useState<HTMLElement | null>(null);
  const stripNodeRef = useRef<HTMLElement | null>(null);
  const suppressRef = useRef(false);
  const isOpen = useIsRowSwipeOpen(id);
  const active = enabled && actionCount > 0;
  const actionsWidth = actionCount * ROW_SWIPE_ACTION_WIDTH;

  const rowRef = useCallback((el: HTMLElement | null) => setRowEl(el), []);
  const stripRef = useCallback((el: HTMLElement | null) => {
    stripNodeRef.current = el;
    setStripEl(el);
  }, []);
  const close = useCallback(() => closeRowSwipe(id), [id]);

  useEffect(() => {
    // stripEl は「要素が来た / 替わった」ことで再実行するための依存。書き込みは ref 経由で行う
    const strip = stripNodeRef.current;
    if (!stripEl || !strip) return;
    strip.style.transition = `width ${SNAP_MS}ms ease-out`;
    strip.style.width = `${active && isOpen ? actionsWidth : 0}px`;
  }, [stripEl, active, isOpen, actionsWidth]);

  useEffect(() => {
    if (!active) closeRowSwipe(id);
  }, [active, id]);
  useEffect(() => () => closeRowSwipe(id), [id]);

  useEffect(() => {
    if (!rowEl || !active) return;
    let g: Gesture | null = null;
    const write = (width: number, animate: boolean) => {
      const strip = stripNodeRef.current;
      if (!strip) return;
      strip.style.transition = animate ? `width ${SNAP_MS}ms ease-out` : 'none';
      strip.style.width = `${width}px`;
    };
    const widthInput = (dx: number, startWidth: number, rowWidth: number) => ({
      startWidth,
      dx,
      actionsWidth,
      fullSwipeEnabled: optsRef.current.fullSwipe !== undefined,
      rowWidth
    });

    const onDown = (e: PointerEvent) => {
      suppressRef.current = false;
      if (swallowSource !== e) swallowSource = null;
      g = null;
      if (e.pointerType === 'mouse') return;
      if (e.target instanceof Node && stripNodeRef.current?.contains(e.target)) return;
      if (isTabSwipeExcludedTarget(e.target, rowEl, e.clientX, window.innerWidth)) return;
      const open = getOpenRowSwipeId() === id;
      // 開いている行を押した時は click を捨てる。閉じるのは指を離した時 / 縦に確定した時
      // （ここで閉じると、そのまま横へ引き直す時に幅が一度 0 へ戻りかける）
      if (open) suppressRef.current = true;
      g = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: Date.now(),
        rowWidth: rowEl.offsetWidth,
        startWidth: open ? actionsWidth : 0,
        axis: null
      };
    };

    /** 開始点からの移動量を見た目の向きで返す */
    const delta = (e: PointerEvent, from: Gesture) =>
      toLocalDelta(e.clientX - from.x, e.clientY - from.y, optsRef.current.rotation ?? 0);

    const onMove = (e: PointerEvent) => {
      if (!g || e.pointerId !== g.pointerId) return;
      const { dx, dy } = delta(e, g);
      if (!g.axis) {
        g.axis = resolveRowSwipeAxis(dx, dy);
        if (g.axis === 'x') suppressRef.current = true;
        if (g.axis === 'y') closeRowSwipe(id);
      }
      if (g.axis !== 'x') return;
      write(rowSwipeVisibleWidth(widthInput(dx, g.startWidth, g.rowWidth)), false);
    };

    const onUp = (e: PointerEvent) => {
      const gesture = g;
      if (!gesture || e.pointerId !== gesture.pointerId) return;
      g = null;
      if (gesture.axis === null && e.type === 'pointerup') closeRowSwipe(id);
      if (gesture.axis !== 'x') return;
      if (e.type === 'pointercancel') {
        write(gesture.startWidth, true);
        return;
      }
      const { dx } = delta(e, gesture);
      const elapsed = Date.now() - gesture.time;
      const width = rowSwipeVisibleWidth(widthInput(dx, gesture.startWidth, gesture.rowWidth));
      const result = resolveRowSwipeRelease({
        width,
        velocityX: elapsed > 0 ? dx / elapsed : 0,
        actionsWidth,
        fullSwipeEnabled: optsRef.current.fullSwipe !== undefined,
        rowWidth: gesture.rowWidth
      });
      if (result === 'open') openRowSwipe(id);
      else closeRowSwipe(id);
      write(result === 'open' ? actionsWidth : 0, true);
      if (result === 'fullSwipe') optsRef.current.fullSwipe?.();
    };

    const onTouchMove = (e: TouchEvent) => {
      if (g?.axis === 'x') e.preventDefault();
    };

    rowEl.addEventListener('pointerdown', onDown, { capture: true });
    rowEl.addEventListener('pointermove', onMove);
    rowEl.addEventListener('pointerup', onUp);
    rowEl.addEventListener('pointercancel', onUp);
    rowEl.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      rowEl.removeEventListener('pointerdown', onDown, { capture: true });
      rowEl.removeEventListener('pointermove', onMove);
      rowEl.removeEventListener('pointerup', onUp);
      rowEl.removeEventListener('pointercancel', onUp);
      rowEl.removeEventListener('touchmove', onTouchMove);
    };
  }, [rowEl, active, actionsWidth, id]);

  useEffect(() => {
    if (!rowEl || !isOpen) return;
    const onOutsideDown = (e: PointerEvent) => {
      if (e.target instanceof Node && rowEl.contains(e.target)) return;
      closeRowSwipe(id);
      if (e.target instanceof Element && e.target.closest('[data-swipe-row]')) swallowSource = e;
    };
    const onScroll = () => closeRowSwipe(id);
    document.addEventListener('pointerdown', onOutsideDown, { capture: true });
    document.addEventListener('scroll', onScroll, { capture: true });
    return () => {
      document.removeEventListener('pointerdown', onOutsideDown, { capture: true });
      document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [rowEl, isOpen, id]);

  const onClickCapture = useCallback((e: ReactMouseEvent) => {
    const swallow = swallowSource !== null || suppressRef.current;
    swallowSource = null;
    suppressRef.current = false;
    if (!swallow || !optsRef.current.enabled) return;
    e.stopPropagation();
    e.preventDefault();
  }, []);

  return { rowRef, stripRef, isOpen, close, onClickCapture };
}
