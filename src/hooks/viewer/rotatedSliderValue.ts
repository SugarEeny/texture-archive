/**
 * 責務: ビューアーの CSS 擬似回転（viewerRotation.ts）中のスライダーで、指の位置から値を求める純関数。
 * 利用元: components/common/RotationAwareSlider
 * 注意: Radix Slider は rect.width と clientX で値を決める。90° CW 回転中の rect は回転後の
 *       縦長の箱で、見た目の左端 = 画面の上端・右端 = 下端なので clientY / rect.height を使う。
 */
import type { ViewerRotation } from './viewerRotation';

interface PointerValueInput {
  rotation: ViewerRotation;
  clientX: number;
  clientY: number;
  rect: { left: number; top: number; width: number; height: number };
  min: number;
  max: number;
  step: number;
  rtl: boolean;
}

export function valueFromRotatedPointer(input: PointerValueInput): number {
  const { rotation, clientX, clientY, rect, min, max, step, rtl } = input;
  const length = rotation === 90 ? rect.height : rect.width;
  const offset = rotation === 90 ? clientY - rect.top : clientX - rect.left;
  const ratio = length > 0 ? Math.min(1, Math.max(0, offset / length)) : 0;
  const raw = min + (rtl ? 1 - ratio : ratio) * (max - min);
  const stepped = min + Math.round((raw - min) / step) * step;
  const clamped = Math.min(max, Math.max(min, stepped));
  // 0.05 刻みなどの浮動小数点の尾を落とす
  return Number(clamped.toFixed(10));
}
