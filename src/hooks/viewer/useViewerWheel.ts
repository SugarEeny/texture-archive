/**
 * マウスホイールイベントでズーム・パン・ページ遷移を制御するフック。
 *
 * 利用元: useViewerOrchestrator
 * 依存: useViewerState (dispatch) / useViewerZoomCoordinator (zoomIn/Out)
 *
 * 注意:
 *   - Ctrl+wheel はズーム、Shift+wheel は水平パン、素の wheel は垂直スクロール/ページ送り
 *   - passive: false で addEventListener するため、preventDefault が有効
 */
import { useEffect } from 'react';
import type { ViewerAction } from './useViewerState';
import type { ViewerZoomMode } from '../../types/viewer';

function isAtBottom(el: HTMLElement): boolean {
  return el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
}

function isAtTop(el: HTMLElement): boolean {
  return el.scrollTop <= 0;
}

type ZoomFn = (anchor?: { x: number; y: number }) => void;

export function useViewerWheel(
  elRef: React.RefObject<HTMLElement | null>,
  dispatch: (action: ViewerAction) => void,
  zoomIn: ZoomFn,
  zoomOut: ZoomFn,
  zoomLevel: number,
  panBy: (dx: number, dy: number) => void,
  zoomMode: ViewerZoomMode,
  scrollNavDisabled = false,
  /** true のとき（ttb+scroll）はネイティブスクロールに委譲してページ送りしない */
  continuousScroll = false
) {
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const anchor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        if (e.deltaY < 0) zoomIn(anchor);
        else zoomOut(anchor);
        return;
      }
      // 縦スクロールモードではネイティブスクロールに委譲（ページ送りしない）
      if (continuousScroll) return;
      if (zoomLevel > 1) {
        e.preventDefault();
        panBy(-e.deltaX, -e.deltaY);
        return;
      }
      if (zoomMode === 'fit') {
        e.preventDefault();
        if (e.deltaY > 0) dispatch({ type: 'NEXT' });
        else if (e.deltaY < 0) dispatch({ type: 'PREV' });
        return;
      }
      // overflow=auto modes (fit-width / dot / custom)
      if (scrollNavDisabled) {
        e.preventDefault();
        return;
      }
      if (e.deltaY > 0 && isAtBottom(el)) {
        e.preventDefault();
        dispatch({ type: 'NEXT' });
        return;
      }
      if (e.deltaY < 0 && isAtTop(el)) {
        e.preventDefault();
        dispatch({ type: 'PREV' });
        return;
      }
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [
    elRef,
    dispatch,
    zoomIn,
    zoomOut,
    zoomLevel,
    panBy,
    zoomMode,
    scrollNavDisabled,
    continuousScroll
  ]);
}
