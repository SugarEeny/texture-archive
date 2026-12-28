/**
 * 責務: fit / custom モード共通のスライド・ピンチ・タップジェスチャをPointerEventで処理する
 *
 * 利用元: useViewerSlideTrackState (ViewerSlideTrack 経由)
 * 依存: gestureCore (TAP_THRESHOLD / pointerDistance / attachPointerHandlers) / viewerTapZone
 *
 * 注意:
 *   - ピンチ開始 (2本目 pointerdown) 以降はスライドデルタを発行しない
 *   - 非 fit モードでは pan は scrollLeft/Top 直接操作のみ（ページ送りは発火しない）
 *   - useViewerPointerGestures とは排他的に使用する（カスタムズームモード時は後者を使う）
 *   - axis='vertical' 時は dy を主軸に使用し、computeTapZoneVertical でゾーンを算出する
 */
import { useEffect, useRef } from 'react';
import { computeTapZone, computeTapZoneVertical } from './viewerTapZone';
import { TAP_THRESHOLD, pointerDistance, attachPointerHandlers } from './gestureCore';
import { toLocalPoint, toLocalDelta } from './viewerRotation';
import type { ViewerRotation } from './viewerRotation';
import type { PinchCenter } from '../../types/viewer';

const SNAP_DISTANCE_RATIO = 0.3;
const SNAP_VELOCITY = 0.5; // px/ms
const MIN_PINCH_SCALE = 0.25;
const MAX_PINCH_SCALE = 4;

interface SlideGestureOptions {
  onSlideDelta: (delta: number) => void;
  onCommit: (direction: 'next' | 'prev') => void;
  onCancel: () => void;
  onTap: (zone: 'left' | 'center' | 'right' | 'top' | 'bottom') => void;
  onPinchUpdate?: (scale: number, center: PinchCenter) => void;
  onPinchCommit?: (scale: number, center: PinchCenter) => void;
  containerWidth: number;
  containerHeight?: number;
  /** 主軸方向。'vertical' 時は dy を主軸に使用する（デフォルト: 'horizontal'）*/
  axis?: 'horizontal' | 'vertical';
  isFit: boolean;
  isFirst?: boolean;
  isLast?: boolean;
  /** CSS 回転モード。指定時はポインタ座標を要素ローカル系に変換する（デフォルト: 0）*/
  rotation?: ViewerRotation;
}

export function useViewerSlideGestures(
  elRef: React.RefObject<HTMLElement | null>,
  opts: SlideGestureOptions
) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const rotationRef = useRef(opts.rotation ?? 0);
  rotationRef.current = opts.rotation ?? 0;

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    // ---- 状態 ----
    const pointers = new Map<number, { x: number; y: number }>();
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let startTime = 0;
    let dragging = false;
    let startZone: 'left' | 'center' | 'right' | 'top' | 'bottom' | null = null;
    let isPinching = false;
    let initPinchDist = 0;
    let pinchScale = 1;
    let lastPinchCenter: PinchCenter = { x: 0, y: 0 };

    // ---- ユーティリティ ----
    function getTwoPointers() {
      const pts = Array.from(pointers.values());
      return { a: pts[0], b: pts[1] };
    }

    function getPinchCenter(): PinchCenter {
      const { a, b } = getTwoPointers();
      // el は effect 冒頭の null ガード済み（クロージャ内では narrowing が効かないため assertion）
      const rect = el!.getBoundingClientRect();
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const local = toLocalPoint(midX, midY, rect, rotationRef.current);
      return { x: local.x, y: local.y };
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.button !== -1 && e.pointerType === 'mouse') return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size >= 2) {
        // ピンチ開始: スライドをキャンセル
        dragging = false;
        const { onCancel } = optsRef.current;
        if (isPinching === false) {
          // 最初の 2 本目 down
          const { a, b } = getTwoPointers();
          initPinchDist = pointerDistance(a, b);
          pinchScale = 1;
          lastPinchCenter = getPinchCenter();
          isPinching = true;
          optsRef.current.onPinchUpdate?.(pinchScale, lastPinchCenter);
          onCancel();
        }
        return;
      }

      // 1 本指
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      startTime = Date.now();
      dragging = true;
      const rect = el.getBoundingClientRect();
      const { axis } = optsRef.current;
      const local = toLocalPoint(e.clientX, e.clientY, rect, rotationRef.current);
      if (axis === 'vertical') {
        // 縦軸モード: 要素ローカル y 方向でゾーン判定
        startZone = computeTapZoneVertical(local.y, local.height);
      } else {
        // 横軸モード: 要素ローカル x 方向でゾーン判定（rotation=90 では sy が ex に対応）
        startZone = computeTapZone(local.x, local.width);
      }
    };

    const onMove = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (isPinching) {
        if (pointers.size >= 2) {
          const { a, b } = getTwoPointers();
          const dist = pointerDistance(a, b);
          if (initPinchDist > 0) {
            pinchScale = Math.min(MAX_PINCH_SCALE, Math.max(MIN_PINCH_SCALE, dist / initPinchDist));
            lastPinchCenter = getPinchCenter();
            optsRef.current.onPinchUpdate?.(pinchScale, lastPinchCenter);
          }
        }
        // size < 2 = ピンチ終了待ち中。残った指の移動は無視する
        return;
      }

      if (!dragging) return;
      const { isFit, axis } = optsRef.current;
      const rotation = rotationRef.current;

      const rawDx = e.clientX - startX;
      const rawDy = e.clientY - startY;
      const rawIncDx = e.clientX - lastX;
      const rawIncDy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      const { dx, dy } = toLocalDelta(rawDx, rawDy, rotation);
      const { dx: incDx, dy: incDy } = toLocalDelta(rawIncDx, rawIncDy, rotation);

      if (!isFit) {
        // 非 fit モード: JS スクロールで直接 pan する（ページ送りは発火しない）
        el.scrollLeft -= incDx;
        el.scrollTop -= incDy;
        return;
      }

      if (axis === 'vertical') {
        // 横移動が支配的なら垂直スワイプをキャンセル
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) return;
        optsRef.current.onSlideDelta(dy);
      } else {
        // 縦移動が支配的なら水平スワイプをキャンセル
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) return;
        optsRef.current.onSlideDelta(dx);
      }
    };

    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);

      if (isPinching) {
        if (pointers.size === 0) {
          // 全指が離れた → commit（最後の onMove で更新された lastPinchCenter を使用）
          optsRef.current.onPinchCommit?.(pinchScale, lastPinchCenter);
          isPinching = false;
          pinchScale = 1;
          initPinchDist = 0;
          lastPinchCenter = { x: 0, y: 0 };
        }
        // size > 0: まだ画面に指が残っている → commit を保留
        return;
      }

      if (!dragging) return;
      dragging = false;
      const {
        isFit,
        isFirst,
        isLast,
        onCommit,
        onCancel,
        onTap,
        containerWidth,
        containerHeight,
        axis
      } = optsRef.current;

      const rawDxUp = e.clientX - startX;
      const rawDyUp = e.clientY - startY;
      const moved = Math.hypot(rawDxUp, rawDyUp);
      const { dx, dy } = toLocalDelta(rawDxUp, rawDyUp, rotationRef.current);
      const elapsed = Date.now() - startTime;
      const isVertical = axis === 'vertical';
      const primary = isVertical ? dy : dx;
      const velocity = elapsed > 0 ? Math.abs(primary) / elapsed : Infinity;

      if (moved < TAP_THRESHOLD) {
        if (startZone) onTap(startZone);
        startZone = null;
        return;
      }
      startZone = null;

      if (!isFit) return;

      if (isVertical) {
        // 縦軸: 横移動が支配的なら無視
        const isVerticalDom = Math.abs(dy) >= Math.abs(dx);
        if (!isVerticalDom) {
          onCancel();
          return;
        }
      } else {
        // 横軸: 縦移動が支配的なら無視
        const isHorizontal = Math.abs(dx) > Math.abs(dy);
        if (!isHorizontal) {
          onCancel();
          return;
        }
      }

      const containerSize = isVertical ? (containerHeight ?? 0) : containerWidth;
      const threshold = containerSize * SNAP_DISTANCE_RATIO;
      const shouldCommit = Math.abs(primary) >= threshold || velocity >= SNAP_VELOCITY;

      if (primary > 0 && !isFirst && shouldCommit) {
        onCommit('prev');
      } else if (primary < 0 && !isLast && shouldCommit) {
        onCommit('next');
      } else {
        onCancel();
      }
    };

    return attachPointerHandlers(el, { onDown, onMove, onUp });
  }, [elRef]);
}
