import sharp, { type Sharp, type SharpOptions } from 'sharp';

/**
 * sharp が 1 枚の入力として受け付ける画素数の上限（幅 × 高さ）。
 * sharp の既定値と同じ 268,402,689 を、既定に頼らず明示する（既定が変わっても挙動を変えないため）。
 * psd の合成だけは別の上限（psdComposite.ts の 1.2 億画素）を持つので、この定数の対象外。
 */
export const MAX_INPUT_PIXELS = 268_402_689;

/** 画像ファイル・バッファを開く sharp の入口。`limitInputPixels` を必ず明示する */
export function openSharp(input: Parameters<typeof sharp>[0], options: SharpOptions = {}): Sharp {
  return sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, ...options });
}
