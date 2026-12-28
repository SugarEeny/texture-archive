/**
 * fit/fit-width/dot/custom のズームモード状態と modeScale・contentSize・containerOverflow を管理するフック。
 *
 * 利用元: useViewerOrchestrator
 * 依存: viewerZoomCalc (computeFitScale / computeContentSize / resolveScaleBounds / clampScale) /
 *       viewerZoomConstants
 *
 * 注意:
 *   - containerSize が変わるたびに modeScale を再計算する
 *   - custom モード時の scale は useViewerZoomCoordinator が別途管理する
 *   - dpr を渡すことで dot モードが物理ピクセル等倍（1/dpr）になる。省略時は 1（CSS px 等倍、従来互換）
 *   - customScale のクランプ範囲は fitScale 相対（resolveScaleBounds）。絶対値だと
 *     極小画像で拡大できず、巨大画像で fit へ降りられなくなる
 *   - fitUpscale=false（既定）は fit の倍率を 1 で頭打ちにする。実描画（max-*）と
 *     一致させるため。true にすると小さい画像も画面いっぱいまで引き伸ばす
 */
import { useState, useCallback } from 'react';
import type { ViewerZoomMode } from '../../types/viewer';
import type { PageGroup } from './pageGrouping';
import {
  computeFitScale,
  computeContentSize,
  clampScale,
  resolveScaleBounds
} from './viewerZoomCalc';
import { ZOOM_STEP_RATIO } from './viewerZoomConstants';

export type ZoomModeResult = {
  mode: ViewerZoomMode;
  setMode: (mode: ViewerZoomMode) => void;
  customScale: number;
  setCustomScale: (s: number) => void;
  incrementCustom: () => void;
  decrementCustom: () => void;
  modeScale: number;
  fitScale: number;
  containerOverflow: 'hidden' | 'auto';
  contentSize: { width: number; height: number } | null;
};

export function useViewerZoomMode(
  containerSize: { w: number; h: number },
  group: PageGroup | null,
  naturalSizes: Map<number, { width: number; height: number }>,
  imageGap: number,
  dpr: number = 1,
  fitUpscale = false
): ZoomModeResult {
  const [mode, setMode] = useState<ViewerZoomMode>('fit');
  const [customScale, setCustomScaleState] = useState(1);

  const contentSize = group ? computeContentSize(group, naturalSizes, imageGap) : null;

  const fitScale =
    contentSize && containerSize.w > 0 && containerSize.h > 0
      ? computeFitScale(
          containerSize.w,
          containerSize.h,
          contentSize.width,
          contentSize.height,
          fitUpscale
        )
      : 1;

  const fitWidthScale =
    contentSize && containerSize.w > 0 ? containerSize.w / contentSize.width : 1;

  const modeScale =
    mode === 'fit'
      ? fitScale
      : mode === 'fit-width'
        ? fitWidthScale
        : mode === 'dot'
          ? 1 / dpr
          : customScale;

  const containerOverflow: 'hidden' | 'auto' = mode === 'fit' ? 'hidden' : 'auto';

  const bounds = resolveScaleBounds(fitScale);
  const { min: boundsMin, max: boundsMax } = bounds;

  const setCustomScale = useCallback(
    (s: number) => {
      setCustomScaleState(clampScale(s, { min: boundsMin, max: boundsMax }));
    },
    [boundsMin, boundsMax]
  );

  const incrementCustom = useCallback(() => {
    setCustomScaleState((prev) =>
      clampScale(Math.round(prev * ZOOM_STEP_RATIO * 100) / 100, { min: boundsMin, max: boundsMax })
    );
  }, [boundsMin, boundsMax]);

  const decrementCustom = useCallback(() => {
    setCustomScaleState((prev) =>
      clampScale(Math.round((prev / ZOOM_STEP_RATIO) * 100) / 100, {
        min: boundsMin,
        max: boundsMax
      })
    );
  }, [boundsMin, boundsMax]);

  return {
    mode,
    setMode,
    customScale,
    setCustomScale,
    incrementCustom,
    decrementCustom,
    modeScale,
    fitScale,
    containerOverflow,
    contentSize
  };
}
