import type { CompletionListItem, ContentDetail } from '../types/ui';
import { getContentTypeLabel } from './contentTypeVisual';
import { isViewerSupported } from './variantDisplay';
import { buildViewerUrl } from './viewerUrl';

/** 読了カードの下に出すラベル。巻数があれば `第n巻`、無ければ作品形式名 */
export function completionCardLabel(
  item: Pick<CompletionListItem, 'volNumber' | 'contentTypeId'>,
  contentTypeNames: ReadonlyMap<string, string>
): string {
  if (item.volNumber != null) return `第${item.volNumber}巻`;
  return contentTypeNames.get(item.contentTypeId) ?? getContentTypeLabel(item.contentTypeId);
}

/** 総ページ数の表示。0 以下・未確定は出さない */
export function formatCompletionPages(totalPages: number | null | undefined): string | null {
  return totalPages != null && totalPages > 0 ? `全${totalPages}ページ` : null;
}

export interface CompletionSummary {
  title: string;
  thumbnailUrl: string | null;
  contentTypeId: string;
  pagesLabel: string | null;
}

/** 読了画面の「いま読み終えた作品」。バリアントなら本体のタイトル（上部バーと同じ規則） */
export function toCompletionSummary(
  content: Pick<
    ContentDetail,
    'title' | 'thumbnailUrl' | 'contentTypeId' | 'totalPages' | 'parentContent'
  >
): CompletionSummary {
  return {
    title: content.parentContent?.title ?? content.title,
    thumbnailUrl: content.thumbnailUrl,
    contentTypeId: content.contentTypeId,
    pagesLabel: formatCompletionPages(content.totalPages)
  };
}

/** 読了カードのクリック先。ビューア対応形式は履歴を置き換えて開く */
export function completionTarget(item: Pick<CompletionListItem, 'id' | 'contentTypeId'>): {
  to: string;
  replace: boolean;
} {
  if (isViewerSupported(item.contentTypeId)) {
    return { to: buildViewerUrl(item.id), replace: true };
  }
  return { to: `/contents/${item.id}`, replace: false };
}
