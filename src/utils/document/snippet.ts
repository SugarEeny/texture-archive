import { buildFullText } from './offsetIndex';
import { IMAGE_PLACEHOLDER } from './documentModel';
import type { DocumentModel } from './documentModel';

/**
 * 指定グローバルオフセットから前方 length 文字の抜粋を返す（しおり一覧の本文プレビュー用）。
 * ブロック区切り（\n）と画像プレースホルダは表示用に整形する。
 */
export function snippetAt(model: DocumentModel, offset: number, length: number): string {
  const full = buildFullText(model.blocks);
  const start = Math.max(0, Math.min(offset, full.length));
  return full
    .slice(start, start + length)
    .replace(/\n/g, ' ')
    .split(IMAGE_PLACEHOLDER)
    .join('')
    .trim();
}
