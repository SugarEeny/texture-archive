import type { ExistingArticleSummary } from '../../contexts/ArticleDraftsProvider';

interface FamilySource {
  id: number;
  contentTypeId: string;
  childVariants?: readonly { id: number; label: string | null; contentTypeId: string }[];
}

/**
 * 編集ページの下書きの初期値。記事は作品（Content + article.md）なので、家族の記事を並べる。
 * 本体が記事なら作品自身を `main`（articleId = 作品自身の ID）として先頭に、子の記事は `child`。
 */
export function buildExistingArticleSummaries(content: FamilySource): ExistingArticleSummary[] {
  const out: ExistingArticleSummary[] = [];
  if (content.contentTypeId === 'article') {
    out.push({ articleId: content.id, label: '', target: 'main' });
  }
  for (const v of content.childVariants ?? []) {
    if (v.contentTypeId === 'article') {
      out.push({ articleId: v.id, label: v.label ?? '', target: 'child' });
    }
  }
  return out;
}
