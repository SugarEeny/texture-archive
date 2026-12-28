/**
 * キーボード操作 (矢印/PageUp/PageDown/Home/End/F/Esc 等) を ViewerState へディスパッチするフック。
 *
 * 利用元: useViewerOrchestrator
 * 依存: useViewerState (dispatch) / useViewerZoomCoordinator (zoomIn/Out) / isDialogKeyEvent
 *
 * 注意:
 *   - input/textarea/select にフォーカスがある場合はキー入力を無視する
 *   - ダイアログ（UnifiedModal・シート）が開いている間も無視する（isDialogKeyEvent）。
 *     isModalOpen はダイアログでない状態（ページ情報の操作中など）を止めるために残す
 *   - ttb+scroll 時、読了オーバーレイ(nextUpOpen=true)の表示中は送り系キーを無効化し、
 *     戻り系キー(ArrowUp/PageUp)でオーバーレイを閉じる（横モードの wrappedDispatch ゲートと同等）
 *   - ttb+paged 時は ArrowDown/Up/Space/PageDown/PageUp でページ送り（dispatch NEXT/PREV）
 */
import { useEffect, useRef, type RefObject } from 'react';
import type { ViewerState, ViewerAction } from './useViewerState';
import type { ViewerZoomMode } from '../../types/viewer';
import { isImeKeyEvent } from '../../utils/imeGuard';
import { isDialogKeyEvent } from '../../utils/dialogKeyGuard';

function isAtBottom(el: HTMLElement): boolean {
  return el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
}

function isAtTop(el: HTMLElement): boolean {
  return el.scrollTop <= 0;
}

export function useViewerKeyboard(
  state: ViewerState,
  dispatch: (action: ViewerAction) => void,
  onClose: () => void,
  onToggleFullscreen?: () => void,
  zoomMode: ViewerZoomMode = 'fit',
  containerRef?: React.RefObject<HTMLElement | null>,
  scrollNavDisabled = false,
  isModalOpen = false,
  snapToPageRef?: RefObject<((page: number) => void) | null>,
  onReachEnd?: () => void,
  snapByRef?: RefObject<((delta: number, behavior?: ScrollBehavior) => void) | null>,
  nextUpOpen = false,
  onCloseNextUp?: () => void
) {
  const stateRef = useRef(state);
  const dispatchRef = useRef(dispatch);
  const onCloseRef = useRef(onClose);
  const onToggleFullscreenRef = useRef(onToggleFullscreen);
  const zoomModeRef = useRef(zoomMode);
  const containerRefRef = useRef(containerRef);
  const scrollNavDisabledRef = useRef(scrollNavDisabled);
  const isModalOpenRef = useRef(isModalOpen);
  const snapToPageRefRef = useRef(snapToPageRef);
  const onReachEndRef = useRef(onReachEnd);
  const snapByRefRef = useRef(snapByRef);
  const nextUpOpenRef = useRef(nextUpOpen);
  const onCloseNextUpRef = useRef(onCloseNextUp);

  stateRef.current = state;
  dispatchRef.current = dispatch;
  onCloseRef.current = onClose;
  onToggleFullscreenRef.current = onToggleFullscreen;
  zoomModeRef.current = zoomMode;
  containerRefRef.current = containerRef;
  scrollNavDisabledRef.current = scrollNavDisabled;
  isModalOpenRef.current = isModalOpen;
  snapToPageRefRef.current = snapToPageRef;
  onReachEndRef.current = onReachEnd;
  snapByRefRef.current = snapByRef;
  nextUpOpenRef.current = nextUpOpen;
  onCloseNextUpRef.current = onCloseNextUp;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (isImeKeyEvent(e)) return;
      if (isModalOpenRef.current || isDialogKeyEvent(e)) return;
      const { direction, totalPages, pageNumber, pageMode } = stateRef.current;
      const isRtl = direction === 'rtl';
      const isTtb = direction === 'ttb';
      const isTtbScroll = isTtb && pageMode === 'scroll';
      const isTtbPaged = isTtb && pageMode !== 'scroll';
      const mode = zoomModeRef.current;
      const container = containerRefRef.current?.current;
      const navDisabled = scrollNavDisabledRef.current;
      const snap = snapToPageRefRef.current?.current;
      const snapBy = snapByRefRef.current?.current;
      const reachEnd = onReachEndRef.current;
      const nextUp = nextUpOpenRef.current;
      const closeNextUp = onCloseNextUpRef.current;

      // --- 縦スクロールモード（ttb + scroll）---
      if (isTtbScroll) {
        switch (e.key) {
          case 'ArrowDown':
          case ' ':
          case 'PageDown':
            e.preventDefault();
            if (nextUp) return; // 読了表示中は送り無効
            if (pageNumber >= totalPages) {
              reachEnd?.();
              return;
            }
            snapBy?.(1);
            return;
          case 'ArrowUp':
          case 'PageUp':
            e.preventDefault();
            if (nextUp) {
              closeNextUp?.();
              return;
            } // 閉じて最終ページに戻る
            snapBy?.(-1);
            return;
          case 'Home':
            e.preventDefault();
            if (nextUp) closeNextUp?.();
            snap?.(1);
            return;
          case 'End':
            e.preventDefault();
            if (nextUp) return;
            if (pageNumber >= totalPages) {
              reachEnd?.();
              return;
            }
            snap?.(totalPages);
            return;
          case 'ArrowLeft':
          case 'ArrowRight':
            e.preventDefault();
            return;
          case 'f':
            onToggleFullscreenRef.current?.();
            return;
          case 'Escape':
            onCloseRef.current();
            return;
        }
        return;
      }

      // --- ttb + paged（縦ページ送り）モード ---
      if (isTtbPaged) {
        switch (e.key) {
          case 'ArrowDown':
          case ' ':
          case 'PageDown':
            e.preventDefault();
            dispatchRef.current({ type: 'NEXT' });
            return;
          case 'ArrowUp':
          case 'PageUp':
            e.preventDefault();
            dispatchRef.current({ type: 'PREV' });
            return;
          case 'Home':
            e.preventDefault();
            dispatchRef.current({ type: 'GOTO', page: 1 });
            return;
          case 'End':
            e.preventDefault();
            dispatchRef.current({ type: 'GOTO', page: totalPages });
            return;
          case 'f':
            onToggleFullscreenRef.current?.();
            return;
          case 'Escape':
            onCloseRef.current();
            return;
        }
        return;
      }

      // --- 横ページ送りモード（ltr / rtl）---
      if (mode !== 'fit' && container) {
        switch (e.key) {
          case ' ':
          case 'PageDown':
            e.preventDefault();
            if (!navDisabled && isAtBottom(container)) {
              dispatchRef.current({ type: 'NEXT' });
            } else if (!navDisabled) {
              container.scrollBy({ top: container.clientHeight, behavior: 'smooth' });
            }
            return;
          case 'PageUp':
            e.preventDefault();
            if (!navDisabled && isAtTop(container)) {
              dispatchRef.current({ type: 'PREV' });
            } else if (!navDisabled) {
              container.scrollBy({ top: -container.clientHeight, behavior: 'smooth' });
            }
            return;
        }
      }

      switch (e.key) {
        case 'ArrowRight':
          e.preventDefault();
          dispatchRef.current({ type: isRtl ? 'PREV' : 'NEXT' });
          break;
        case 'ArrowLeft':
          e.preventDefault();
          dispatchRef.current({ type: isRtl ? 'NEXT' : 'PREV' });
          break;
        case ' ':
        case 'PageDown':
          e.preventDefault();
          dispatchRef.current({ type: 'NEXT' });
          break;
        case 'PageUp':
          e.preventDefault();
          dispatchRef.current({ type: 'PREV' });
          break;
        case 'Home':
          e.preventDefault();
          dispatchRef.current({ type: 'GOTO', page: 1 });
          break;
        case 'End':
          e.preventDefault();
          dispatchRef.current({ type: 'GOTO', page: totalPages });
          break;
        case 'f':
          onToggleFullscreenRef.current?.();
          break;
        case 'Escape':
          onCloseRef.current();
          break;
      }
    };
    document.addEventListener('keydown', handler, { capture: true });
    return () => document.removeEventListener('keydown', handler, { capture: true });
  }, []);
}
