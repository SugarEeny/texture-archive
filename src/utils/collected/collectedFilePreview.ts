// 採録の束（images）の中身から「<img> で出せる位置」「出せない形式のラベル」を導く純関数。
// 配信口は psd / clip を返さない（404）ので、取り込み前の表示はこれで枠を切り替える。
// 拡張子の表はサーバ側（Node 非依存）を import し、フロントに写さない。

import { RENDERED_IMAGE_EXTENSIONS } from '../../../server/helpers/renderedImage/renderedImageExtensions';
import { isImageFile } from '../fileUtils';

/** psd / clip の表示ラベル（「PSD」「CLIP」）。それ以外は null */
export function renderedFormatLabelOf(name: string): string | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return (RENDERED_IMAGE_EXTENSIONS as readonly string[]).includes(ext) ? ext.toUpperCase() : null;
}

/**
 * `<img>` で出せる画像の先頭の位置（0 始まり）。ファイル名が不明（undefined）なら 0 とみなす
 * （従来どおり）。出せる画像が 1 枚も無ければ null
 */
export function previewIndexOf(names: readonly string[] | undefined): number | null {
  if (!names) return 0;
  const index = names.findIndex(isImageFile);
  return index < 0 ? null : index;
}

/** 束で先頭にある psd / clip のラベル（出せる画像が無いときの枠に出す）。無い・不明なら null */
export function firstRenderedFormatLabel(names: readonly string[] | undefined): string | null {
  for (const name of names ?? []) {
    const label = renderedFormatLabelOf(name);
    if (label) return label;
  }
  return null;
}
