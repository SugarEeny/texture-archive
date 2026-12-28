/**
 * 責務: zoom mode が fit に遷移した瞬間に canvasRef の scrollLeft/scrollTop を 0 にリセットする。
 *        custom/dot モードのパンは DOM scroll に保持されるため、fit 復帰時の残留スクロールを除去する。
 *
 * 利用元: useViewerOrchestrator
 * 依存: なし（標準 React hooks のみ）
 *
 * 注意:
 *   - fit 中は overflow-hidden のため scroll=0 が正しい状態。冪等・安全な書き込み。
 *   - mode 変化のたびに発火し fit のときのみ作用する。fit 以外は no-op。
 *   - canvasRef は mutable ref のため exhaustive-deps を disable する（useViewerZoomAnchor と同様）。
 */
import { useLayoutEffect, type RefObject } from 'react';
import type { ViewerZoomMode } from '../../types/viewer';

export function useResetScrollOnFit(
  canvasRef: RefObject<HTMLElement | null>,
  mode: ViewerZoomMode
) {
  useLayoutEffect(() => {
    if (mode !== 'fit') return;
    const el = canvasRef.current;
    if (!el) return;
    el.scrollLeft = 0;
    el.scrollTop = 0;
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
}
