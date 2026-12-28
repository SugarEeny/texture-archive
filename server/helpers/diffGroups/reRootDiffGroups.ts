import type { Prisma } from '../prismaClient';

/**
 * 本体の入れ替え（promote）で、差分グループの家族の代表を付け替える。
 * member 行の `contentId`（ページを持つ作品）は動かさず、`rootContentId` だけを新しい本体へ寄せる。
 * 計算状態（diffGroupVersion / diffGroupedAt / diffGroupsEditedAt）は Content 側の列なので、
 * promotePlan の単値の交換で本体へ付いてくる。
 *
 * member 行を書く経路は `persistDiffGroups` のほかに、この付け替えだけ。
 * トランザクションの中で呼ぶ。付け替えた行数を返す。
 */
export async function reRootDiffGroups(
  tx: Prisma.TransactionClient,
  oldRootId: number,
  newRootId: number
): Promise<number> {
  const r = await tx.contentDiffGroupMember.updateMany({
    where: { rootContentId: oldRootId },
    data: { rootContentId: newRootId }
  });
  return r.count;
}
