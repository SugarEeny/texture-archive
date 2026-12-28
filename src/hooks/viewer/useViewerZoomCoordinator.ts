/**
 * ズームモード切替 (cycle/in/out) とロングプレスズームの統合ハンドラを生成するフック。
 *
 * 利用元: useViewerOrchestrator
 * 依存: useViewerZoomMode (zoom state) / zoomModeCycle / viewerZoomConstants /
 *       viewerZoomCalc (resolveScaleBounds / clampScale)
 *
 * 注意:
 *   - zoomInAt/zoomOutAt は custom モードのみ動作し、fit 系モードでは scale を変更しない
 *   - ロングプレスで custom モードに切替後、scale を増加させる
 *   - 上下限は絶対値ではなく fitScale 相対（resolveScaleBounds）。極小画像で
 *     canZoomIn / canZoomOut が同時に false になるのを防ぐ
 */
import { useCallback } from 'react';
import type { ViewerZoomMode } from '../../types/viewer';
import { FIT_TOLERANCE, ZOOM_STEP_RATIO } from './viewerZoomConstants';
import { clampScale, resolveScaleBounds } from './viewerZoomCalc';
import { cycleZoomMode } from './zoomModeCycle';

type ZoomModeHandle = {
  mode: ViewerZoomMode;
  modeScale: number;
  fitScale: number;
  customScale: number;
  setMode: (m: ViewerZoomMode) => void;
  setCustomScale: (s: number) => void;
  incrementCustom: () => void;
  decrementCustom: () => void;
};

type LongPressHandle = {
  zoomLevel: number;
  zoomSource: string;
};

export function useViewerZoomCoordinator(zm: ZoomModeHandle, lp: LongPressHandle) {
  const effectiveScale = zm.modeScale * lp.zoomLevel;
  const bounds = resolveScaleBounds(zm.fitScale);

  const shouldRevertToFit =
    zm.mode === 'custom' &&
    lp.zoomSource !== 'longpress' &&
    Math.abs(zm.customScale - zm.fitScale) <= FIT_TOLERANCE * Math.max(zm.fitScale, 0.01);

  const canZoomIn = effectiveScale < bounds.max;
  const canZoomOut = effectiveScale > zm.fitScale + FIT_TOLERANCE;

  const wrappedZoomIn = useCallback(() => {
    if (zm.mode !== 'custom') {
      const next = clampScale(Math.round(zm.modeScale * ZOOM_STEP_RATIO * 100) / 100, bounds);
      zm.setMode('custom');
      zm.setCustomScale(next);
    } else {
      zm.incrementCustom();
    }
  }, [zm, bounds]);

  const wrappedZoomOut = useCallback(() => {
    // 黒帯許容: cover フロアなし。fitScale を下限として帯ゾーンに自然に降りる
    if (zm.mode !== 'custom') {
      const next = Math.round((zm.modeScale / ZOOM_STEP_RATIO) * 100) / 100;
      if (next <= zm.fitScale) {
        zm.setMode('fit');
      } else {
        zm.setMode('custom');
        zm.setCustomScale(next);
      }
    } else {
      const next = Math.round((zm.customScale / ZOOM_STEP_RATIO) * 100) / 100;
      if (next <= zm.fitScale) {
        zm.setMode('fit');
      } else {
        zm.decrementCustom();
      }
    }
  }, [zm]);

  const toggleDotFit = useCallback(() => {
    zm.setMode(zm.mode === 'dot' ? 'fit' : 'dot');
  }, [zm]);

  const cycleMode = useCallback(() => {
    zm.setMode(cycleZoomMode(zm.mode));
  }, [zm]);

  return {
    wrappedZoomIn,
    wrappedZoomOut,
    toggleDotFit,
    cycleMode,
    effectiveScale,
    shouldRevertToFit,
    canZoomIn,
    canZoomOut
  };
}
