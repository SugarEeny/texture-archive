/** クリエイターの使用件数の数え方。マスタの一覧・削除の可否・統合の案内で、同じ数を出すために共有する */
export const CREATOR_USAGE_SELECT = {
  contentCreatorAssignments: true,
  contentSubscriptions: true,
  contentSocialMedias: true,
  contentPurchases: true
} as const;

export function creatorUsageCount(count: Record<keyof typeof CREATOR_USAGE_SELECT, number>) {
  return (
    count.contentCreatorAssignments +
    count.contentSubscriptions +
    count.contentSocialMedias +
    count.contentPurchases
  );
}
