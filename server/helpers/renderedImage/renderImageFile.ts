// psd / clip の実際の描画（decode → sharp で再エンコード、または PNG そのまま）を行う。
// キャッシュ（.meta/rendered への保存・再利用）は renderedImageStore.ts の責務で、
// このファイルは「1 回描画する」ことだけを知っている。
import path from 'path';
import sharp from 'sharp';
import { decodePsdComposite } from '../psd/psdComposite';
import { readClipPreview } from '../clip/clipPreview';
import { RenderedImageError } from './renderedImageError';
import type { RenderedImageExt } from './renderedImageKinds';

export type RenderedImageFormat = 'webp' | 'png';

export interface RenderedImageResult {
  buffer: Buffer;
  format: RenderedImageFormat;
  width: number;
  height: number;
}

type Renderer = (absPath: string) => Promise<RenderedImageResult>;

/** psd 合成画像の書き出し品質（WebP）。ここを変えたら renderedImageStore.ts の RENDERER_VERSION を上げること */
const PSD_WEBP_QUALITY = 90;
/** libwebp が 1 辺に許容する上限 px。超える場合は WebP ではなく PNG にする */
const WEBP_MAX_EDGE = 16383;

/** 合成後の寸法から書き出し形式を決める（1辺が libwebp の上限を超えたら PNG） */
export function pickCompositeFormat(width: number, height: number): RenderedImageFormat {
  return width > WEBP_MAX_EDGE || height > WEBP_MAX_EDGE ? 'png' : 'webp';
}

async function renderPsd(absPath: string): Promise<RenderedImageResult> {
  const { width, height, data } = await decodePsdComposite(absPath);
  const raw = sharp(data, { raw: { width, height, channels: 4 } });
  const format = pickCompositeFormat(width, height);
  const buffer =
    format === 'png'
      ? await raw.png().toBuffer()
      : await raw.webp({ quality: PSD_WEBP_QUALITY }).toBuffer();
  return { buffer, format, width, height };
}

async function renderClip(absPath: string): Promise<RenderedImageResult> {
  const { png, width, height } = await readClipPreview(absPath);
  return { buffer: png, format: 'png', width, height };
}

const RENDERERS: Record<RenderedImageExt, Renderer> = {
  psd: renderPsd,
  clip: renderClip
};

function extOf(absPath: string): string {
  return path.extname(absPath).slice(1).toLowerCase();
}

/**
 * ファイルの拡張子（psd/clip）から描画関数を引いて実行する。
 * psd は統合画像を RGBA8 で読み出し、sharp の raw 入力から WebP q90 で書き出す
 * （1 辺が {@link WEBP_MAX_EDGE} を超える場合のみ PNG）。clip はキャンバスプレビューの
 * PNG をそのまま返す（再エンコードしない）。
 */
export async function renderImageFile(absPath: string): Promise<RenderedImageResult> {
  const ext = extOf(absPath);
  const renderer = (RENDERERS as Partial<Record<string, Renderer>>)[ext];
  if (!renderer) {
    throw new RenderedImageError('unsupported', `対応していない拡張子です（${ext || '(なし)'}）`);
  }
  return renderer(absPath);
}
