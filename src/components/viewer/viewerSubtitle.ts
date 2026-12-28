import type { ContentDetail } from '../../types/ui';

/**
 * ビューアー上部バーのサブタイトル。サークル → 購入の作者 → サブスクの作者 → SNS の作者の順。
 * 画像・文章・動画ビューアーで共有する。
 */
export function getAuthorSubtitle(content: ContentDetail): string | undefined {
  return (
    content.publisherName ||
    content.purchaseAuthorName ||
    content.authorName ||
    content.socialMediaAuthorName ||
    undefined
  );
}
