import type { ContentDiff } from '../../hooks/useContentDiff';
import type { DraftChangeSummary } from './articleDraftSummary';

/** 作品の差分に記事の差分を足したもの。記事は見出しと件数だけで、本文は持たない */
export type ContentDiffWithArticles = ContentDiff & {
  articleChanges: DraftChangeSummary | null;
};

/**
 * useContentDiff の結果へ記事の差分を合成する（useContentDiff は触らない: 入力全体を毎レンダー
 * JSON.stringify するので、本文を渡さない）。
 * articleDirty は「保存で何かが起きる下書きがあるか」で、更新ボタンの有効と未保存ガードに効く。
 * summary は確認を開くときに計算した要約（無ければ null）
 */
export function withArticleDiff(
  diff: ContentDiff,
  articleDirty: boolean,
  summary: DraftChangeSummary | null
): ContentDiffWithArticles {
  return {
    ...diff,
    hasAnyChanges: diff.hasAnyChanges || articleDirty,
    articleChanges: summary
  };
}
