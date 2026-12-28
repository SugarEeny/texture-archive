/**
 * PC マウス操作専用のパン・ロングプレスズーム・タップを処理するフック。スワイプは無効。
 *
 * 利用元: useViewerOrchestrator (ContentsReadPage 経由)
 * 依存: gestureCore (TAP_THRESHOLD / attachPointerHandlers) / viewerTapZone / viewerPointerButton
 *
 * 注意:
 *   - useViewerSlideGestures とは排他的に使用する（タッチ時は gestureRef=nullRef で本フック無効化）
 *   - ロングプレスは 300ms 後に zoom-in を発火する。move > TAP_THRESHOLD でキャンセル
 *   - PC スワイプ（ドラッグ）によるページ送りは意図しない誤操作となるため削除済み
 *   - verticalScrollActive: ttb+scroll のとき elRef.current が null になるため、
 *     ページ送り切替時に effect が再実行されリスナーを貼り直すためのトリガー用引数。
 *     ロジック内では使用しない（useViewerWheel の continuousScroll と同パターン）
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { computeTapZone, computeTapZoneVertical } from './viewerTapZone';
import { isPrimaryPointer } from './viewerPointerButton';
import { TAP_THRESHOLD, attachPointerHandlers } from './gestureCore';
import type { ViewerZoomMode } from '../../types/viewer';

const LONG_PRESS_MS = 300;
const LONG_PRESS_ZOOM = 2;

export function clampPan(
  pan: { x: number; y: number },
  zoom: number,
  el: HTMLElement | null,
  content: HTMLElement | null
): { x: number; y: number } {
  if (!el || !content) return pan;
  const maxX = Math.max(0, (content.offsetWidth * zoom - el.clientWidth) / 2);
  const maxY = Math.max(0, (content.offsetHeight * zoom - el.clientHeight) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, pan.x)),
    y: Math.min(maxY, Math.max(-maxY, pan.y))
  };
}

export function useViewerPointerGestures(
  elRef: React.RefObject<HTMLElement | null>,
  contentRef: React.RefObject<HTMLElement | null>,
  onTap: (zone: 'left' | 'center' | 'right' | 'top' | 'bottom') => void,
  zoomMode: ViewerZoomMode = 'fit',
  axis: 'horizontal' | 'vertical' = 'horizontal',
  verticalScrollActive = false
) {
  const [zoomLevel, setZoomLevelState] = useState(1);
  const [panOffset, setPanOffsetState] = useState({ x: 0, y: 0 });
  const [zoomSource, setZoomSource] = useState<'none' | 'longpress' | 'wheel'>('none');
  const [isDragging, setIsDragging] = useState(false);
  const zoomLevelRef = useRef(1);
  const panOffsetRef = useRef({ x: 0, y: 0 });
  const zoomSourceRef = useRef<'none' | 'longpress' | 'wheel'>('none');
  const dragActiveRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startZoneRef = useRef<'left' | 'center' | 'right' | 'top' | 'bottom' | null>(null);
  const axisRef = useRef(axis);
  axisRef.current = axis;
  const panStartRef = useRef({ x: 0, y: 0, px: 0, py: 0 });
  const downPosRef = useRef({ x: 0, y: 0 });
  const anchorRef = useRef({ cx: 0, cy: 0 });

  const setZoom = useCallback((z: number) => {
    zoomLevelRef.current = z;
    setZoomLevelState(z);
  }, []);

  const setPan = useCallback(
    (p: { x: number; y: number }) => {
      const clamped = clampPan(p, zoomLevelRef.current, elRef.current, contentRef.current);
      panOffsetRef.current = clamped;
      setPanOffsetState(clamped);
    },
    [elRef, contentRef]
  );

  const zoomIn = useCallback(() => {
    zoomSourceRef.current = 'wheel';
    setZoomSource('wheel');
    setZoom(Math.min(zoomLevelRef.current + 0.5, 4));
  }, [setZoom]);

  const zoomOut = useCallback(() => {
    const next = Math.max(zoomLevelRef.current - 0.5, 1);
    setZoom(next);
    if (next === 1) {
      zoomSourceRef.current = 'none';
      setZoomSource('none');
      setPan({ x: 0, y: 0 });
    }
  }, [setZoom, setPan]);

  const onTapRef = useRef(onTap);
  onTapRef.current = onTap;

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    const onDown = (e: PointerEvent) => {
      if (!isPrimaryPointer(e.button)) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      startZoneRef.current =
        axisRef.current === 'vertical'
          ? computeTapZoneVertical(y, rect.height)
          : computeTapZone(x, rect.width);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        px: panOffsetRef.current.x,
        py: panOffsetRef.current.y
      };
      downPosRef.current = { x: e.clientX, y: e.clientY };
      anchorRef.current = {
        cx: e.clientX - (rect.left + rect.width / 2),
        cy: e.clientY - (rect.top + rect.height / 2)
      };
      el.setPointerCapture(e.pointerId);
      if (zoomMode !== 'fit') {
        dragActiveRef.current = true;
        setIsDragging(true);
        return;
      }
      if (zoomSourceRef.current === 'wheel') {
        dragActiveRef.current = true;
        setIsDragging(true);
        return;
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        zoomSourceRef.current = 'longpress';
        setZoomSource('longpress');
        dragActiveRef.current = true;
        setIsDragging(true);
        const { cx, cy } = anchorRef.current;
        const anchorPan = {
          x: (1 - LONG_PRESS_ZOOM) * cx,
          y: (1 - LONG_PRESS_ZOOM) * cy
        };
        setZoom(LONG_PRESS_ZOOM);
        setPan(anchorPan);
        panStartRef.current.px = panOffsetRef.current.x;
        panStartRef.current.py = panOffsetRef.current.y;
      }, LONG_PRESS_MS);
    };

    const onMove = (e: PointerEvent) => {
      if (!dragActiveRef.current) return;
      if (zoomSourceRef.current === 'none' && zoomMode !== 'fit') {
        const dx = e.clientX - panStartRef.current.x;
        const dy = e.clientY - panStartRef.current.y;
        el.scrollLeft -= dx;
        el.scrollTop -= dy;
        panStartRef.current = { ...panStartRef.current, x: e.clientX, y: e.clientY };
        return;
      }
      setPan({
        x: panStartRef.current.px + e.clientX - panStartRef.current.x,
        y: panStartRef.current.py + e.clientY - panStartRef.current.y
      });
    };

    const onUp = (e: PointerEvent) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const dx = e.clientX - downPosRef.current.x;
      const dy = e.clientY - downPosRef.current.y;
      const moved = Math.hypot(dx, dy);
      const isTap = moved < TAP_THRESHOLD;
      dragActiveRef.current = false;
      setIsDragging(false);
      if (zoomSourceRef.current === 'longpress') {
        zoomSourceRef.current = 'none';
        setZoomSource('none');
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if (zoomSourceRef.current === 'wheel') {
        if (isTap && startZoneRef.current === 'center') onTapRef.current('center');
      } else if (isTap && startZoneRef.current) {
        onTapRef.current(startZoneRef.current);
      }
      startZoneRef.current = null;
    };

    const cleanup = attachPointerHandlers(el, { onDown, onMove, onUp });
    return () => {
      cleanup();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [elRef, setZoom, setPan, zoomMode, verticalScrollActive]);

  const panBy = useCallback(
    (dx: number, dy: number) => {
      setPan({
        x: panOffsetRef.current.x + dx,
        y: panOffsetRef.current.y + dy
      });
    },
    [setPan]
  );

  return { zoomLevel, panOffset, zoomIn, zoomOut, panBy, zoomSource, isDragging };
}
