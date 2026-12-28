import type { ViewerZoomMode } from '../../types/viewer';
import type { PageGroup } from './pageGrouping';
import { FIT_MAX_FACTOR, MAX_SCALE, MIN_SCALE } from './viewerZoomConstants';

export interface ScaleBounds {
  min: number;
  max: number;
}

/**
 * custom 倍率のクランプ範囲を fitScale 相対で決める。
 *
 * 絶対値（0.1〜8）だけだと両端で破綻する:
 *   - コンテナより遥かに小さい画像は fitScale が 8 を超え、拡大も縮小もできなくなる
 *   - 巨大な画像は fitScale が 0.1 を下回り、custom から fit へ降りられなくなる
 */
export function resolveScaleBounds(fitScale: number): ScaleBounds {
  return {
    min: Math.min(MIN_SCALE, fitScale),
    max: Math.max(MAX_SCALE, fitScale * FIT_MAX_FACTOR)
  };
}

export function clampScale(s: number, bounds: ScaleBounds): number {
  return Math.max(bounds.min, Math.min(bounds.max, s));
}

/**
 * コンテナに収まる倍率を返す。
 *
 * `upscale` を渡さない限り **1 を上限にクランプする**。描画側 (`getImgClass('fit')` の
 * `max-w-full max-h-full`) が縮小方向にしか効かないため、クランプしないと
 * 「モデルは 3 倍・実描画は等倍」のような乖離が生まれ、表示%も拡大操作の起点も狂う。
 */
export function computeFitScale(
  containerW: number,
  containerH: number,
  contentW: number,
  contentH: number,
  upscale = false
): number {
  if (containerW <= 0 || containerH <= 0 || contentW <= 0 || contentH <= 0) return 1;
  const raw = Math.min(containerW / contentW, containerH / contentH);
  return upscale ? raw : Math.min(1, raw);
}

interface SlideScaleParams {
  zoomMode: ViewerZoomMode;
  group: PageGroup | null;
  naturalSizes: Map<number, { width: number; height: number }>;
  imageGap: number;
  containerW: number;
  containerH: number;
  /** 現在グループの modeScale。fit 以外はグループに依らないのでそのまま使う */
  modeScale: number;
  fitUpscale: boolean;
}

/**
 * 描画するグループごとの実効倍率を返す。
 *
 * fit / fit-width の倍率は**グループごとに違う**（ページのサイズが違えば収まり方も違う）。
 * `modeScale` は現在グループのものなので、前後スロットや遷移中の表示グループに
 * そのまま当てるとサイズ混在の作品で別倍率の描画になる。
 *
 * fit-width に `fitUpscale` を効かせないのは、画面幅モードはユーザーが明示的に
 * 「幅いっぱい」を選んだ状態であり、引き伸ばしの可否を問う余地がないため。
 */
export function resolveSlideScale(p: SlideScaleParams): number {
  if ((p.zoomMode !== 'fit' && p.zoomMode !== 'fit-width') || !p.group) return p.modeScale;
  const contentSize = computeContentSize(p.group, p.naturalSizes, p.imageGap);
  if (!contentSize) return p.modeScale;
  if (p.zoomMode === 'fit-width') {
    return p.containerW > 0 ? p.containerW / contentSize.width : p.modeScale;
  }
  return computeFitScale(
    p.containerW,
    p.containerH,
    contentSize.width,
    contentSize.height,
    p.fitUpscale
  );
}

interface PinchScrollParams {
  prevMode: ViewerZoomMode;
  prevModeScale: number;
  target: number;
  contentSz: { width: number; height: number };
  containerW: number;
  containerH: number;
  pinchX: number;
  pinchY: number;
  oldScrollLeft: number;
  oldScrollTop: number;
}

export function computePinchScrollTarget(p: PinchScrollParams): { left: number; top: number } {
  const r = p.target / p.prevModeScale;
  const oldW = p.contentSz.width * p.prevModeScale;
  const oldH = p.contentSz.height * p.prevModeScale;
  const newW = p.contentSz.width * p.target;
  const newH = p.contentSz.height * p.target;
  const imageLeftOld =
    p.prevMode === 'custom' && oldW > p.containerW ? -p.oldScrollLeft : (p.containerW - oldW) / 2;
  const imageTopOld =
    p.prevMode === 'custom' && oldH > p.containerH ? -p.oldScrollTop : (p.containerH - oldH) / 2;
  return {
    left: newW > p.containerW ? (p.pinchX - imageLeftOld) * r - p.pinchX : 0,
    top: newH > p.containerH ? (p.pinchY - imageTopOld) * r - p.pinchY : 0
  };
}

export function computeContentSize(
  group: PageGroup,
  naturalSizes: Map<number, { width: number; height: number }>,
  imageGap: number
): { width: number; height: number } | null {
  if (group.kind === 'single') {
    return naturalSizes.get(group.page) ?? null;
  }
  const right = naturalSizes.get(group.right);
  const left = naturalSizes.get(group.left);
  if (!right || !left) return null;
  return {
    width: right.width + left.width + imageGap,
    height: Math.max(right.height, left.height)
  };
}
