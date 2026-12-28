import { type Metadata } from 'sharp';
import { openSharp } from './openSharp';
import { PAGE_QUALITY_LONG_EDGE, type PageQuality } from './pageQuality';

const WEBP_QUALITY: Record<PageQuality, number> = {
  thumb: 65,
  light: 78,
  original: 78
};

/**
 * ページ画像を画質ごとの長辺まで縮めた webp を返す。縮めない（原寸のまま配信する）ときは null。
 * 動く画像（GIF・アニメーション WebP）は light では縮めない — sharp は既定で先頭のコマしか読まず、
 * 縮めると静止画になるため。thumb はサムネ欄に大きな原寸を流さないよう先頭のコマで縮める。
 * 複数ページの TIFF も pages > 1 になるが、ブラウザが原寸を描けないので従来どおり縮める
 */
function isAnimated(meta: Metadata): boolean {
  return (meta.format === 'gif' || meta.format === 'webp') && (meta.pages ?? 1) > 1;
}

export async function resizePageBuffer(buf: Buffer, q: PageQuality): Promise<Buffer | null> {
  const longEdge = PAGE_QUALITY_LONG_EDGE[q];
  if (longEdge === null) return null;
  const meta = await openSharp(buf).metadata();
  if (q === 'light' && isAnimated(meta)) return null;
  const max = Math.max(meta.width ?? 0, meta.height ?? 0);
  if (max <= longEdge) return null;
  return openSharp(buf, { failOn: 'none' })
    .resize(longEdge, longEdge, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY[q] })
    .toBuffer();
}
