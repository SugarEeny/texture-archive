import type { ContentDetail } from '../types/ui';

/**
 * 作品の編集ページの URL。編集ルートは形式ごと（purchase / subscription / social_media）。
 * article を渡すと記事タブを開く（`?article=<記事 id>` / `?article=new`。useOpenArticleFromParam が読む）
 */
export function buildContentEditUrl(
  contentId: number,
  platformType: ContentDetail['platformType'],
  article?: number | 'new'
): string {
  const base = `/contents/${contentId}/edit/${platformType}`;
  return article === undefined ? base : `${base}?article=${article}`;
}
