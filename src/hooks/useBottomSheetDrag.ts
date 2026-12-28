import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 責務: BottomSheet を下方向ドラッグ（指追従）で閉じるためのジェスチャー状態を管理する。
 *       ドラッグ量 dragY をインライン transform に渡し、離した時に shouldDismiss で
 *       閉じる / スナップバックを判定。閉じる場合は CLOSE_ANIM_MS のスライド後に onClose。
 * 利用元: src/components/BottomSheet.tsx（contentRef / dragY / grabHandlers / requestClose を使用）
 * 依存: なし（実描画は BottomSheet 側の transform + transition）
 * 注意: transitionend には依存せず setTimeout で閉じ確定（jsdom 非発火 / reduce-motion 対策）。
 *       velocity は微小 dt（< MIN_DT_MS）を無視して単発イベントのスパイクを防ぐ。
 *       open が true になった時に dragY/closing をリセット（再オープンで残留しないよう）。
 */

export const CLOSE_DISTANCE_RATIO = 0.25;
export const CLOSE_VELOCITY = 0.5; // px/ms（viewer の SNAP_VELOCITY と同値）
export const CLOSE_ANIM_MS = 260;
const MIN_DT_MS = 8;

/** 下方向のドラッグ距離が高さの一定割合を超える、または下向き速度が速ければ閉じる */
export function shouldDismiss(distance: number, height: number, velocity: number): boolean {
  if (distance <= 0) return false;
  return distance > height * CLOSE_DISTANCE_RATIO || velocity > CLOSE_VELOCITY;
}

interface DragState {
  startY: number;
  lastY: number;
  lastT: number;
  velocity: number;
}

export function useBottomSheetDrag(open: boolean, onClose: () => void) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<DragState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [closing, setClosing] = useState(false);

  const sheetHeight = useCallback(() => {
    const h = contentRef.current?.clientHeight;
    return h && h > 0 ? h : window.innerHeight;
  }, []);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- open 時のドラッグ状態リセット
    setDragY(0);
    setDragging(false);
    setClosing(false);
  }, [open]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const requestClose = useCallback(() => {
    setDragging(false);
    setClosing(true);
    setDragY(sheetHeight());
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(onClose, CLOSE_ANIM_MS);
  }, [onClose, sheetHeight]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* jsdom 等で未対応でも無視 */
    }
    const now = Date.now();
    drag.current = { startY: e.clientY, lastY: e.clientY, lastT: now, velocity: 0 };
    setDragging(true);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const now = Date.now();
    const dt = now - d.lastT;
    if (dt >= MIN_DT_MS) d.velocity = (e.clientY - d.lastY) / dt;
    d.lastY = e.clientY;
    d.lastT = now;
    setDragY(Math.max(0, e.clientY - d.startY));
  }, []);

  const onPointerUp = useCallback(() => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d) return;
    const distance = Math.max(0, d.lastY - d.startY);
    if (shouldDismiss(distance, sheetHeight(), d.velocity)) requestClose();
    else setDragY(0);
  }, [requestClose, sheetHeight]);

  return {
    contentRef,
    dragY,
    dragging,
    closing,
    requestClose,
    grabHandlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp }
  };
}
