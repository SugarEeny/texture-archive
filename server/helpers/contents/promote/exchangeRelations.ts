import type { Prisma } from '../../prismaClient';

/**
 * 本体の入れ替え（promote）で、旧本体と新本体の間で「交換」する関連テーブルの行。
 * いずれもトランザクションの中で呼ぶ。主キーが contentId を含むテーブルは、
 * 「両方読む → 両方消す → 入れ替えて作る」で衝突を避ける（途中の状態を作らない）。
 */
type Tx = Prisma.TransactionClient;

/** 購入 / 定期購読 / SNS のプラットフォーム別の 1 行（contentId が主キー） */
async function exchangePlatformRows(tx: Tx, a: number, b: number): Promise<void> {
  const where = { contentId: { in: [a, b] } };
  const [purchases, subscriptions, socials] = await Promise.all([
    tx.contentPurchase.findMany({ where }),
    tx.contentSubscription.findMany({ where }),
    tx.contentSocialMedia.findMany({ where })
  ]);
  const other = (id: number): number => (id === a ? b : a);
  await Promise.all([
    tx.contentPurchase.deleteMany({ where }),
    tx.contentSubscription.deleteMany({ where }),
    tx.contentSocialMedia.deleteMany({ where })
  ]);
  await tx.contentPurchase.createMany({
    data: purchases.map((r) => ({ ...r, contentId: other(r.contentId) }))
  });
  await tx.contentSubscription.createMany({
    data: subscriptions.map((r) => ({ ...r, contentId: other(r.contentId) }))
  });
  await tx.contentSocialMedia.createMany({
    data: socials.map((r) => ({ ...r, contentId: other(r.contentId) }))
  });
}

async function exchangeAssignments(tx: Tx, a: number, b: number): Promise<void> {
  const where = { contentId: { in: [a, b] } };
  const other = (id: number): number => (id === a ? b : a);
  const [creators, tags] = await Promise.all([
    tx.contentCreatorAssignment.findMany({ where }),
    tx.contentTagAssignment.findMany({ where })
  ]);
  await tx.contentCreatorAssignment.deleteMany({ where });
  await tx.contentTagAssignment.deleteMany({ where });
  await tx.contentCreatorAssignment.createMany({
    data: creators.map((r) => ({ ...r, contentId: other(r.contentId) }))
  });
  await tx.contentTagAssignment.createMany({
    data: tags.map((r) => ({ ...r, contentId: other(r.contentId) }))
  });
}

/** 価格記録は id で引いて付け替える（片方向の updateMany だと全件が片側へ寄る） */
async function exchangePriceRecords(tx: Tx, a: number, b: number): Promise<void> {
  const rows = await tx.priceRecord.findMany({
    where: { contentId: { in: [a, b] } },
    select: { id: true, contentId: true }
  });
  const ofA = rows.filter((r) => r.contentId === a).map((r) => r.id);
  const ofB = rows.filter((r) => r.contentId === b).map((r) => r.id);
  await Promise.all([
    ofA.length > 0
      ? tx.priceRecord.updateMany({ where: { id: { in: ofA } }, data: { contentId: b } })
      : null,
    ofB.length > 0
      ? tx.priceRecord.updateMany({ where: { id: { in: ofB } }, data: { contentId: a } })
      : null
  ]);
}

/** マイリストは主キーが (listId, contentId)。追加日時（createdAt）を保つため作り直しで交換する */
async function exchangeListItems(tx: Tx, a: number, b: number): Promise<void> {
  const where = { contentId: { in: [a, b] } };
  const items = await tx.contentListItem.findMany({ where });
  await tx.contentListItem.deleteMany({ where });
  await tx.contentListItem.createMany({
    data: items.map((r) => ({ ...r, contentId: r.contentId === a ? b : a }))
  });
}

export async function exchangeRelations(tx: Tx, oldMainId: number, newMainId: number) {
  // 同じ行を触らない 5 つなので、順序に意味はない。読み書きが競合しないよう直列にする
  await exchangePlatformRows(tx, oldMainId, newMainId);
  await exchangeAssignments(tx, oldMainId, newMainId);
  await exchangePriceRecords(tx, oldMainId, newMainId);
  await exchangeListItems(tx, oldMainId, newMainId);
}
