import type { PrismaClient } from '../../prismaClient';

export interface ContentHit {
  id: number;
  title: string;
  parentContentId: number | null;
}

export interface RelatedContents {
  byPublisher: Map<number, ContentHit[]>;
  byCreator: Map<number, ContentHit[]>;
}

const CONTENT_SELECT = { id: true, title: true, parentContentId: true, deletedAt: true } as const;
type ContentRow = {
  id: number;
  title: string;
  parentContentId: number | null;
  deletedAt: Date | null;
};

function push(map: Map<number, ContentHit[]>, key: number, row: ContentRow): void {
  if (row.deletedAt !== null) return;
  const hit: ContentHit = { id: row.id, title: row.title, parentContentId: row.parentContentId };
  const bucket = map.get(key);
  if (!bucket) map.set(key, [hit]);
  else if (!bucket.some((h) => h.id === hit.id)) bucket.push(hit);
}

/** 作者の逆引き。担当（assignment）・定額支援・SNS・購入の作者の 4 経路を一括で引く */
async function findByCreators(db: PrismaClient, ids: number[]) {
  const content = { select: CONTENT_SELECT };
  const [assigned, subscribed, social, purchased] = await Promise.all([
    db.contentCreatorAssignment.findMany({
      where: { creatorId: { in: ids } },
      select: { creatorId: true, content }
    }),
    db.contentSubscription.findMany({
      where: { authorId: { in: ids } },
      select: { authorId: true, content }
    }),
    db.contentSocialMedia.findMany({
      where: { authorId: { in: ids } },
      select: { authorId: true, content }
    }),
    db.contentPurchase.findMany({
      where: { authorId: { in: ids } },
      select: { authorId: true, content }
    })
  ]);
  return [
    ...assigned.map((r) => [r.creatorId, r.content] as const),
    ...subscribed.map((r) => [r.authorId, r.content] as const),
    ...social.map((r) => [r.authorId, r.content] as const),
    // where で in 指定済みなので null は来ない（型の絞り込み用）
    ...purchased.flatMap((r) => (r.authorId === null ? [] : [[r.authorId, r.content] as const]))
  ];
}

async function findByPublishers(db: PrismaClient, ids: number[]) {
  const rows = await db.contentPurchase.findMany({
    where: { publisherId: { in: ids } },
    select: { publisherId: true, content: { select: CONTENT_SELECT } }
  });
  // where で in 指定済みなので null は来ないが、作者から買った作品は publisherId が null になりうる
  return rows.flatMap((r) => (r.publisherId === null ? [] : [[r.publisherId, r.content] as const]));
}

/**
 * 出版社・作者から作品を逆引きする。ゴミ箱は除くが、バリアントの子は返す（本体への畳み込みは後段）。
 * 作者は担当に加えて定額支援・SNS・購入の作者の作品も対象。集合が空なら引かず、クエリ数は集合の大きさに依らない。
 */
export async function relatedContents(
  db: PrismaClient,
  publisherIds: Set<number>,
  creatorIds: Set<number>
): Promise<RelatedContents> {
  const [pubs, creators] = await Promise.all([
    publisherIds.size > 0 ? findByPublishers(db, [...publisherIds]) : [],
    creatorIds.size > 0 ? findByCreators(db, [...creatorIds]) : []
  ]);
  const byPublisher = new Map<number, ContentHit[]>();
  const byCreator = new Map<number, ContentHit[]>();
  for (const [id, row] of pubs) push(byPublisher, id, row);
  for (const [id, row] of creators) push(byCreator, id, row);
  return { byPublisher, byCreator };
}
