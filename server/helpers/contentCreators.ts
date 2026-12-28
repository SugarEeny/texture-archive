/**
 * 作品に紐づく作家 id の解決。
 *
 * texture-archive の作家は4経路ある — 役割付きの `ContentCreatorAssignment`、`ContentSubscription.authorId`、
 * `ContentSocialMedia.authorId`、`ContentPurchase.authorId`（作者から買った作品）。**このうち1つでも欠かすと数字が食い違う**:
 * assignment だけを見ると、編集でミラーが落ちたサブスク / SNS 作品が作家別集計から消える。
 * 逆に4経路を単純に足すと、原作と作画を兼ねる作家や assignment とミラーが重なった作品を
 * 二重に数える。
 *
 * `filterBuilder.buildCreatorScope`（作家フィルタ）と `entityOverview`（作家ページの作品数）が
 * 同じ規則で動いており、統計もここを共用することでドリルダウン先の件数と一致させる。
 */
export interface ContentCreatorSources {
  creatorAssignments: readonly { creatorId: number }[];
  /** ContentSubscription.authorId。select していない場合は省略可 */
  subscriptionAuthorId?: number | null;
  /** ContentSocialMedia.authorId。select していない場合は省略可 */
  socialMediaAuthorId?: number | null;
  /** ContentPurchase.authorId（サークルを持たない購入作品）。select していない場合は省略可 */
  purchaseAuthorId?: number | null;
}

/** 作品1件に紐づく作家 id の集合（重複除去済み） */
export function resolveContentCreatorIds(content: ContentCreatorSources): Set<number> {
  const ids = new Set<number>();
  for (const a of content.creatorAssignments) ids.add(a.creatorId);
  if (content.subscriptionAuthorId != null) ids.add(content.subscriptionAuthorId);
  if (content.socialMediaAuthorId != null) ids.add(content.socialMediaAuthorId);
  if (content.purchaseAuthorId != null) ids.add(content.purchaseAuthorId);
  return ids;
}
