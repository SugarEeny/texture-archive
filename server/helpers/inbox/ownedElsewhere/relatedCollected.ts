import type { PrismaClient } from '../../prismaClient';
import type { OwnedCollectedIndex, OwnedCollectedRow } from './ownedCollectedIndex';
import {
  loadPublisherIdByName,
  loadRemembered,
  loadUniqueCreatorIdByName,
  pairKey
} from './resolveQueryEntities';

export interface RelatedCollected {
  byPublisher: Map<number, number[]>;
  byCreator: Map<number, number[]>;
}

const creatorNamesOf = (r: OwnedCollectedRow): string[] =>
  [r.primaryCreator, ...r.creatorNames].filter((n): n is string => n !== null);

function add(map: Map<number, number[]>, key: number, collectedId: number): void {
  const bucket = map.get(key);
  if (!bucket) map.set(key, [collectedId]);
  else if (!bucket.includes(collectedId)) bucket.push(collectedId);
}

/** 出版社 id に寄りうる名前（本名・別名）と、覚えた対応の組 */
async function publisherLeads(db: PrismaClient, ids: number[]) {
  const [pubs, aliases, remembered] = await Promise.all([
    db.publisher.findMany({ where: { id: { in: ids } }, select: { name: true } }),
    db.publisherAlias.findMany({ where: { publisherId: { in: ids } }, select: { name: true } }),
    db.collectedSitePublisher.findMany({
      where: { publisherId: { in: ids } },
      select: { platformId: true, publisherExternalId: true }
    })
  ]);
  return {
    names: new Set([...pubs, ...aliases].map((r) => r.name)),
    pairs: new Set(remembered.map((r) => pairKey(r.platformId, r.publisherExternalId)))
  };
}

/** 作者 id に寄りうる名前（本名・別名）と、覚えた対応の組 */
async function creatorLeads(db: PrismaClient, ids: number[]) {
  const [creators, aliases, remembered] = await Promise.all([
    db.creator.findMany({ where: { id: { in: ids } }, select: { name: true } }),
    db.creatorAlias.findMany({ where: { creatorId: { in: ids } }, select: { name: true } }),
    db.collectedPayeeCreator.findMany({
      where: { creatorId: { in: ids } },
      select: { platformId: true, payeeExternalId: true }
    })
  ]);
  return {
    names: new Set([...creators, ...aliases].map((r) => r.name)),
    pairs: new Set(remembered.map((r) => pairKey(r.platformId, r.payeeExternalId)))
  };
}

async function matchPublishers(
  db: PrismaClient,
  rows: OwnedCollectedRow[],
  ids: Set<number>,
  out: Map<number, number[]>
): Promise<void> {
  const leads = await publisherLeads(db, [...ids]);
  const keyOf = (r: OwnedCollectedRow): string | null =>
    r.publisherExternalId ? pairKey(r.platformId, r.publisherExternalId) : null;
  const candidates = rows.filter((r) => {
    const k = keyOf(r);
    return (
      (k !== null && leads.pairs.has(k)) || (r.publisher !== null && leads.names.has(r.publisher))
    );
  });
  if (candidates.length === 0) return;
  // 解決は照会側と同じ規則: 外部 ID の対応が名前に勝ち、名前は本名 → 別名
  const [byName, remembered] = await Promise.all([
    loadPublisherIdByName(db, [
      ...new Set(candidates.flatMap((r) => (r.publisher ? [r.publisher] : [])))
    ]),
    loadRemembered(
      db,
      candidates.flatMap((r): Array<[number, string]> =>
        r.publisherExternalId ? [[r.platformId, r.publisherExternalId]] : []
      )
    )
  ]);
  for (const r of candidates) {
    const k = keyOf(r);
    const id =
      (k ? remembered.publisher.get(k) : undefined) ??
      (r.publisher ? byName.get(r.publisher) : undefined);
    if (id !== undefined && ids.has(id)) add(out, id, r.id);
  }
}

async function matchCreators(
  db: PrismaClient,
  rows: OwnedCollectedRow[],
  ids: Set<number>,
  out: Map<number, number[]>
): Promise<void> {
  const leads = await creatorLeads(db, [...ids]);
  const keyOf = (r: OwnedCollectedRow): string | null =>
    r.primaryCreatorExternalId ? pairKey(r.platformId, r.primaryCreatorExternalId) : null;
  const candidates = rows.filter((r) => {
    const k = keyOf(r);
    return (k !== null && leads.pairs.has(k)) || creatorNamesOf(r).some((n) => leads.names.has(n));
  });
  if (candidates.length === 0) return;
  // 作者は ID の対応 ∪ 本名 ∪ 別名がちょうど 1 人に決まる名前
  const [byName, remembered] = await Promise.all([
    loadUniqueCreatorIdByName(db, [...new Set(candidates.flatMap(creatorNamesOf))]),
    loadRemembered(
      db,
      candidates.flatMap((r): Array<[number, string]> =>
        r.primaryCreatorExternalId ? [[r.platformId, r.primaryCreatorExternalId]] : []
      )
    )
  ]);
  for (const r of candidates) {
    const k = keyOf(r);
    const resolved = new Set<number>();
    const viaId = k ? remembered.creator.get(k) : undefined;
    if (viaId !== undefined) resolved.add(viaId);
    for (const n of creatorNamesOf(r)) {
      const id = byName.get(n);
      if (id !== undefined) resolved.add(id);
    }
    for (const id of resolved) if (ids.has(id)) add(out, id, r.id);
  }
}

/**
 * 出版社・作者から、購入のある採録を逆引きする（値は採録 id）。
 * 全採録を解決せず、まず対象 id に寄りうる名前・外部 ID で索引の行を絞り、
 * 絞れた行にだけ照会側と同じ優先順位（ID の対応が名前に勝つ・本名が別名に勝つ・
 * 作者はちょうど 1 人）を掛ける。名前だけ一致して別の人に解決される行を当てないため。
 * 集合が空なら引かず、クエリ数は集合の大きさに依らない。
 */
export async function relatedCollected(
  db: PrismaClient,
  index: OwnedCollectedIndex,
  publisherIds: Set<number>,
  creatorIds: Set<number>
): Promise<RelatedCollected> {
  const byPublisher = new Map<number, number[]>();
  const byCreator = new Map<number, number[]>();
  await Promise.all([
    publisherIds.size > 0 ? matchPublishers(db, index.rows, publisherIds, byPublisher) : null,
    creatorIds.size > 0 ? matchCreators(db, index.rows, creatorIds, byCreator) : null
  ]);
  return { byPublisher, byCreator };
}
