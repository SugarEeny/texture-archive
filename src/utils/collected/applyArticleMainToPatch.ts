// 記事本文を本体にして取り込む確定時、パッチの作品形式を「記事」にそろえる純関数。
// ダイアログの state（setContentTypeId）は書かない: useCollectedSelectionState が contentTypeId の
// 変化を「行を触った」とみなし、対応表に「→ 記事」を覚えてしまうため、確定時のパッチにだけ載せる。

import type { MetadataPatch } from '../fileMetadata/applyMetadataImport';

/**
 * 記事本文を持つパッチの contentTypeId を 'article' にする。
 * 実効の作品形式（パッチの値 ?? 現在の値）が既に記事なら触らず、同じ参照を返す。
 */
export function applyArticleMainToPatch(
  patch: MetadataPatch,
  currentContentTypeId: string
): MetadataPatch {
  if (patch.articleBody === undefined) return patch;
  if ((patch.contentTypeId ?? currentContentTypeId) === 'article') return patch;
  return { ...patch, contentTypeId: 'article' };
}
