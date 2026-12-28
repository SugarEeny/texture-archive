import { openSharp } from '../openSharp';
import { HttpError } from '../HttpError';
import type { ImageImportTargetSettings } from '../appSettings/imageImportSchema';
import {
  planImageTransform,
  type ImageTransformPlan,
  type RasterOutputFormat
} from './imageTransformPlan';

export interface TransformedImage {
  data: Buffer;
  format: RasterOutputFormat;
}

/** gif / webp はアニメーションの可能性があるので全フレームを読む */
const ANIMATABLE: ReadonlySet<RasterOutputFormat> = new Set(['gif', 'webp']);

/**
 * ラスタ画像を設定に従って加工する（アイコン・バナー共用）。
 * 方針は planImageTransform が決める。無加工（keep）のときは受け取ったバイト列をそのまま返す。
 *
 * - gif / webp 入力は `animated: true` で読み、アニメーションを保つ（高さは pageHeight で測る）
 * - アニメでない画像は `.rotate()` で EXIF の向きを実描画へ反映する（再エンコードで向きタグが落ちるため）
 *
 * @throws HttpError(400) 画像として読み取れない場合
 */
export async function transformRasterImage(
  buf: Buffer,
  format: RasterOutputFormat,
  settings: ImageImportTargetSettings
): Promise<TransformedImage> {
  const animatable = ANIMATABLE.has(format);
  const meta = await openSharp(buf, { animated: animatable })
    .metadata()
    .catch(() => null);
  if (meta === null) throw new HttpError(400, '画像を読み取れませんでした');

  const plan = planImageTransform(settings, {
    format,
    width: meta.width ?? 0,
    height: meta.pageHeight ?? meta.height ?? 0
  });
  if (plan.kind === 'keep') return { data: buf, format };

  const isAnimated = (meta.pages ?? 1) > 1;
  const data = await encode(buf, animatable, isAnimated, plan).catch(() => null);
  if (data === null) throw new HttpError(400, '画像を読み取れませんでした');
  if (plan.keepIfLarger && data.length >= buf.length) return { data: buf, format };
  return { data, format: plan.outFormat };
}

async function encode(
  buf: Buffer,
  animatable: boolean,
  isAnimated: boolean,
  plan: Extract<ImageTransformPlan, { kind: 'transform' }>
): Promise<Buffer> {
  let pipeline = openSharp(buf, { animated: animatable });
  if (!isAnimated) pipeline = pipeline.rotate();
  if (plan.maxSize !== null) {
    pipeline = pipeline.resize(plan.maxSize, plan.maxSize, {
      fit: 'inside',
      withoutEnlargement: true
    });
  }
  switch (plan.outFormat) {
    case 'webp':
      return pipeline.webp(plan.quality === null ? {} : { quality: plan.quality }).toBuffer();
    case 'jpeg':
      return pipeline.jpeg().toBuffer();
    case 'gif':
      return pipeline.gif().toBuffer();
    case 'png':
      return pipeline.png().toBuffer();
  }
}
