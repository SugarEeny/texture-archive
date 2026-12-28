import type { ImageImportTargetSettings } from '../appSettings/imageImportSchema';

/** 加工方針の入力に使う画像形式（entityIcon.ts の IconFormat と同じ集合。循環 import を避け独立定義） */
export type PlanImageFormat = 'svg' | 'png' | 'webp' | 'jpeg' | 'gif';
export type RasterOutputFormat = Exclude<PlanImageFormat, 'svg'>;

export type ImageTransformPlan =
  /** 受け取ったバイト列をそのまま保存する */
  | { kind: 'keep' }
  | {
      kind: 'transform';
      /** 長辺をこの px に収める。null = 縮小しない */
      maxSize: number | null;
      outFormat: RasterOutputFormat;
      /** webp 出力のときの品質。webp 設定が無効なら null（sharp の既定） */
      quality: number | null;
      /** 結果が元のバイト列以上なら元を保存する（縮小しない WebP 化のみ true） */
      keepIfLarger: boolean;
    };

/**
 * 設定と画像の寸法から、どう加工するかを決める純関数。
 * SVG は常に対象外（サニタイズのみ）。長辺が上限ちょうどなら縮小しない。
 * gif の縮小は gif のまま（png へ寄せない）。
 */
export function planImageTransform(
  settings: ImageImportTargetSettings,
  input: { format: PlanImageFormat; width: number; height: number }
): ImageTransformPlan {
  const { format, width, height } = input;
  if (format === 'svg') return { kind: 'keep' };

  const { resize, webp } = settings;
  const needResize = resize.enabled && Math.max(width, height) > resize.maxSize;
  const toWebp = webp.enabled && format !== 'webp';
  if (!needResize && !toWebp) return { kind: 'keep' };

  const outFormat: RasterOutputFormat = webp.enabled ? 'webp' : format;
  return {
    kind: 'transform',
    maxSize: needResize ? resize.maxSize : null,
    outFormat,
    quality: outFormat === 'webp' && webp.enabled ? webp.quality : null,
    keepIfLarger: !needResize
  };
}
