import type { PrismaClient } from '../../prismaClient';
import { findPlatformByName } from '../../platformLookup';
import type { OwnedElsewhereWork } from './ownedElsewhereSchema';

export interface ResolvedQuery {
  platformId: number | null;
  publisherId: number | null;
  creatorIds: Set<number>;
}

const nfc = (v: string): string => v.normalize('NFC');
export const pairKey = (platformId: number, externalId: string): string =>
  `${platformId}\u0000${externalId}`;
const compact = <T>(values: ReadonlyArray<T | null | undefined>): T[] => [
  ...new Set(values.filter((v): v is T => v != null))
];

/** 作品ごとの platform を名前で引く（作らない）。名前は重複を畳んで 1 回ずつ */
async function resolvePlatforms(db: PrismaClient, works: OwnedElsewhereWork[]) {
  const names = compact(works.map((w) => w.platform));
  const found = await Promise.all(names.map((n) => findPlatformByName(db, n)));
  const byName = new Map(names.map((n, i) => [n, found[i]?.id ?? null]));
  return works.map((w) => byName.get(w.platform) ?? null);
}

/**
 * 出版社の名前 → id。本名 → 別名の順（entityResolver.lookupPublisherId と同じ。本名が別名に勝つ）を
 * `in` の一括 2 クエリで引く
 */
export async function loadPublisherIdByName(db: PrismaClient, names: string[]) {
  if (names.length === 0) return new Map<string, number>();
  const [byName, byAlias] = await Promise.all([
    db.publisher.findMany({ where: { name: { in: names } }, select: { id: true, name: true } }),
    db.publisherAlias.findMany({
      where: { name: { in: names } },
      select: { name: true, publisherId: true }
    })
  ]);
  const map = new Map<string, number>();
  for (const a of byAlias) map.set(a.name, a.publisherId);
  for (const p of byName) map.set(p.name, p.id);
  return map;
}

/**
 * 作者の名前 → id。本名 ∪ 別名がちょうど 1 人に決まる名前だけ
 * （resolveCollected の lookupUniqueCreatorId と同じ。0 人・2 人以上は入れない）
 */
export async function loadUniqueCreatorIdByName(db: PrismaClient, names: string[]) {
  if (names.length === 0) return new Map<string, number>();
  const [byName, byAlias] = await Promise.all([
    db.creator.findMany({ where: { name: { in: names } }, select: { id: true, name: true } }),
    db.creatorAlias.findMany({
      where: { name: { in: names } },
      select: { name: true, creatorId: true }
    })
  ]);
  const ids = new Map<string, Set<number>>();
  for (const r of [
    ...byName.map((c) => [c.name, c.id] as const),
    ...byAlias.map((a) => [a.name, a.creatorId] as const)
  ]) {
    const set = ids.get(r[0]) ?? new Set<number>();
    set.add(r[1]);
    ids.set(r[0], set);
  }
  const unique = new Map<string, number>();
  for (const [name, set] of ids) if (set.size === 1) unique.set(name, [...set][0] as number);
  return unique;
}

/** 覚えた対応（platformId, 外部 ID）→ id。組の掛け合わせで多めに引き、メモリで組を絞る */
export async function loadRemembered(db: PrismaClient, pairs: Array<[number, string]>) {
  const wanted = new Set(pairs.map(([p, e]) => pairKey(p, e)));
  const platformIds = compact(pairs.map(([p]) => p));
  const externalIds = compact(pairs.map(([, e]) => e));
  if (wanted.size === 0)
    return { publisher: new Map<string, number>(), creator: new Map<string, number>() };
  const where = { platformId: { in: platformIds } };
  const [pubs, creators] = await Promise.all([
    db.collectedSitePublisher.findMany({
      where: { ...where, publisherExternalId: { in: externalIds } }
    }),
    db.collectedPayeeCreator.findMany({ where: { ...where, payeeExternalId: { in: externalIds } } })
  ]);
  const publisher = new Map<string, number>();
  for (const r of pubs) {
    const k = pairKey(r.platformId, r.publisherExternalId);
    if (wanted.has(k)) publisher.set(k, r.publisherId);
  }
  const creator = new Map<string, number>();
  for (const r of creators) {
    const k = pairKey(r.platformId, r.payeeExternalId);
    if (wanted.has(k)) creator.set(k, r.creatorId);
  }
  return { publisher, creator };
}

type Remembered = Awaited<ReturnType<typeof loadRemembered>>;
type Lookups = {
  remembered: Remembered;
  pubByName: Map<string, number>;
  creatorByName: Map<string, number>;
};

const creatorNamesOf = (w: OwnedElsewhereWork): string[] =>
  [w.primaryCreator, ...(w.creators ?? []).map((c) => c.name)].filter((n): n is string => !!n);

/** 1 件ぶんの解決。ID の対応を先に見て、無ければ名前 */
function resolveOne(w: OwnedElsewhereWork, pid: number | null, l: Lookups): ResolvedQuery {
  const pubKey = pid != null && w.publisherExternalId ? pairKey(pid, w.publisherExternalId) : null;
  const creatorKey =
    pid != null && w.primaryCreatorExternalId ? pairKey(pid, w.primaryCreatorExternalId) : null;
  const publisherId =
    (pubKey ? l.remembered.publisher.get(pubKey) : undefined) ??
    (w.publisher ? l.pubByName.get(nfc(w.publisher)) : undefined) ??
    null;
  const creatorIds = new Set<number>();
  const remembered = creatorKey ? l.remembered.creator.get(creatorKey) : undefined;
  if (remembered !== undefined) creatorIds.add(remembered);
  for (const name of creatorNamesOf(w)) {
    const id = l.creatorByName.get(nfc(name));
    if (id !== undefined) creatorIds.add(id);
  }
  return { platformId: pid, publisherId, creatorIds };
}

function externalIdPairs(works: OwnedElsewhereWork[], platformIds: Array<number | null>) {
  const pairs: Array<[number, string]> = [];
  works.forEach((w, i) => {
    const pid = platformIds[i];
    if (pid == null) return;
    if (w.publisherExternalId) pairs.push([pid, w.publisherExternalId]);
    if (w.primaryCreatorExternalId) pairs.push([pid, w.primaryCreatorExternalId]);
  });
  return pairs;
}

/**
 * 照会側の出版社・作者を一括で解決する（読み取りだけ。何も作らない。入力と同順）。
 * 規則は採録の解決（resolveCollected）と同じ: サイト上の ID の対応が名前に勝ち、
 * 出版社は本名 → 別名、作者は本名 ∪ 別名がちょうど 1 人のときだけ。
 * 未登録の platform は null にして ID の経路だけ飛ばす（名前の解決は続ける）。
 * クエリ数は件数に比例しない（名前・ID を畳んで `in` で引く）。
 */
export async function resolveQueryEntities(
  db: PrismaClient,
  works: OwnedElsewhereWork[]
): Promise<ResolvedQuery[]> {
  const platformIds = await resolvePlatforms(db, works);
  const publisherNames = compact(works.map((w) => (w.publisher ? nfc(w.publisher) : null)));
  const creatorNames = compact(works.flatMap(creatorNamesOf).map(nfc));
  const [pubByName, creatorByName, remembered] = await Promise.all([
    loadPublisherIdByName(db, publisherNames),
    loadUniqueCreatorIdByName(db, creatorNames),
    loadRemembered(db, externalIdPairs(works, platformIds))
  ]);
  const lookups: Lookups = { remembered, pubByName, creatorByName };
  return works.map((w, i) => resolveOne(w, platformIds[i] ?? null, lookups));
}
