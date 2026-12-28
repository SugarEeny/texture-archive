import type { PrismaClient } from '../../prismaClient';
import { pairKey } from './resolveQueryEntities';

/** 照会 1 件の self。作品は root、採録は購入のあるものの id */
export interface SelfRef {
  contentRootId: number | null;
  collectedId: number | null;
}

export interface SelfKey {
  platformId: number | null;
  externalId: string;
}

const uniq = <T>(values: T[]): T[] => [...new Set(values)];

/**
 * 作品 id → 本体（root）の id。子は親に畳む。ゴミ箱の作品は落とし、親がゴミ箱なら子も落とす。
 * 結果に無い id は「root にならない」。
 */
export async function resolveRoots(db: PrismaClient, ids: number[]): Promise<Map<number, number>> {
  const roots = new Map<number, number>();
  if (ids.length === 0) return roots;
  const rows = await db.content.findMany({
    where: { id: { in: uniq(ids) } },
    select: { id: true, parentContentId: true, deletedAt: true }
  });
  const parentIds = uniq(
    rows.flatMap((r) => (r.parentContentId === null ? [] : [r.parentContentId]))
  );
  const parents =
    parentIds.length === 0
      ? []
      : await db.content.findMany({
          where: { id: { in: parentIds } },
          select: { id: true, deletedAt: true }
        });
  const aliveParents = new Set(parents.filter((p) => p.deletedAt === null).map((p) => p.id));
  for (const r of rows) {
    if (r.deletedAt !== null) continue;
    if (r.parentContentId === null) roots.set(r.id, r.id);
    else if (aliveParents.has(r.parentContentId)) roots.set(r.id, r.parentContentId);
  }
  return roots;
}

/** (platformId, externalId) の組を一括で引くための where（掛け合わせで多めに引き、組は呼び出し側で絞る） */
function keyWhere(keys: SelfKey[]) {
  const known = keys.filter(
    (k): k is { platformId: number; externalId: string } => k.platformId !== null
  );
  return {
    known,
    where: {
      platformId: { in: uniq(known.map((k) => k.platformId)) },
      externalId: { in: uniq(known.map((k) => k.externalId)) }
    }
  };
}

/**
 * 照会ごとの self を求める（作らない・一括）。作品は同じ鍵の root（ゴミ箱以外）、
 * 採録は同じ鍵で購入のあるもの。購入の無い採録は self にしない。
 */
export async function findSelves(db: PrismaClient, keys: SelfKey[]): Promise<SelfRef[]> {
  const { known, where } = keyWhere(keys);
  if (known.length === 0) return keys.map(() => ({ contentRootId: null, collectedId: null }));
  const [contents, collecteds] = await Promise.all([
    db.content.findMany({ where, select: { id: true, platformId: true, externalId: true } }),
    db.collectedMetadata.findMany({
      where: { ...where, purchasedAt: { not: null } },
      select: { id: true, platformId: true, externalId: true }
    })
  ]);
  const roots = await resolveRoots(
    db,
    contents.map((c) => c.id)
  );
  const contentByKey = new Map(
    contents.flatMap((c) =>
      c.platformId !== null && c.externalId !== null
        ? [[pairKey(c.platformId, c.externalId), c.id] as const]
        : []
    )
  );
  const collectedByKey = new Map(
    collecteds.map((c) => [pairKey(c.platformId, c.externalId), c.id])
  );
  return keys.map((k) => {
    if (k.platformId === null) return { contentRootId: null, collectedId: null };
    const key = pairKey(k.platformId, k.externalId);
    const contentId = contentByKey.get(key);
    return {
      contentRootId: contentId === undefined ? null : (roots.get(contentId) ?? null),
      collectedId: collectedByKey.get(key) ?? null
    };
  });
}

/**
 * 採録 → 紐付く作品の root（優先順に並べた全候補）。
 * (a) 同じ鍵の作品 (b) priceRecordId → PriceRecord.contentId (c) 記事の取り込み先 (d) 作品ファイルの取り込み先。
 * ゴミ箱の取り込み先は候補から落とす。`includeKey: false` は (a) を除く（人が結んだ関係だけを見たいとき）。
 */
async function collectedTargets(
  db: PrismaClient,
  ids: number[],
  includeKey: boolean
): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  if (ids.length === 0) return out;
  const rows = await db.collectedMetadata.findMany({
    where: { id: { in: uniq(ids) } },
    select: { id: true, platformId: true, externalId: true, priceRecordId: true }
  });
  const { where } = keyWhere(
    rows.map((r) => ({ platformId: r.platformId, externalId: r.externalId }))
  );
  const priceIds = rows.flatMap((r) => (r.priceRecordId === null ? [] : [r.priceRecordId]));
  const [byKey, byPrice, byArticle, byFileSet] = await Promise.all([
    includeKey
      ? db.content.findMany({ where, select: { id: true, platformId: true, externalId: true } })
      : [],
    priceIds.length > 0
      ? db.priceRecord.findMany({
          where: { id: { in: priceIds } },
          select: { id: true, contentId: true }
        })
      : [],
    db.content.findMany({
      where: { articleCollectedId: { in: rows.map((r) => r.id) } },
      select: { id: true, articleCollectedId: true }
    }),
    db.collectedFileSet.findMany({
      where: { collectedId: { in: rows.map((r) => r.id) }, importedContentId: { not: null } },
      select: { collectedId: true, importedContentId: true }
    })
  ]);
  const keyMap = new Map(
    byKey.flatMap((c) =>
      c.platformId !== null && c.externalId !== null
        ? [[pairKey(c.platformId, c.externalId), c.id] as const]
        : []
    )
  );
  const priceMap = new Map(byPrice.map((p) => [p.id, p.contentId]));
  const articleMap = new Map(byArticle.map((c) => [c.articleCollectedId, c.id]));
  const fileSetMap = new Map(byFileSet.map((f) => [f.collectedId, f.importedContentId]));
  const candidates = new Map<number, number[]>();
  for (const r of rows) {
    const list = [
      keyMap.get(pairKey(r.platformId, r.externalId)),
      r.priceRecordId === null ? undefined : priceMap.get(r.priceRecordId),
      articleMap.get(r.id),
      fileSetMap.get(r.id) ?? undefined
    ].filter((v): v is number => v !== undefined);
    candidates.set(r.id, list);
  }
  const roots = await resolveRoots(db, [...candidates.values()].flat());
  for (const [id, list] of candidates) {
    out.set(id, uniq(list.flatMap((c) => (roots.has(c) ? [roots.get(c) as number] : []))));
  }
  return out;
}

/** 採録 id → 畳み込み先の root（優先順位は collectedTargets）。紐付かない採録は含めない */
export async function foldCollected(db: PrismaClient, ids: number[]): Promise<Map<number, number>> {
  const targets = await collectedTargets(db, ids, true);
  const folded = new Map<number, number>();
  for (const [id, list] of targets) if (list.length > 0) folded.set(id, list[0] as number);
  return folded;
}

/** root → 作品ファイルの貸し元・借り手の root（家族のどれかが貸し借りしている相手） */
async function fileSourceNeighbors(
  db: PrismaClient,
  roots: number[]
): Promise<Map<number, Set<number>>> {
  const neighbors = new Map<number, Set<number>>();
  if (roots.length === 0) return neighbors;
  const family = await db.content.findMany({
    where: { OR: [{ id: { in: roots } }, { parentContentId: { in: roots } }] },
    select: { id: true, parentContentId: true, fileSourceContentId: true }
  });
  const rootOf = new Map(family.map((f) => [f.id, f.parentContentId ?? f.id]));
  const borrowers = await db.content.findMany({
    where: { fileSourceContentId: { in: family.map((f) => f.id) } },
    select: { id: true, fileSourceContentId: true }
  });
  const pairs: Array<[number, number]> = [
    ...family.flatMap((f): Array<[number, number]> =>
      f.fileSourceContentId === null ? [] : [[f.parentContentId ?? f.id, f.fileSourceContentId]]
    ),
    ...borrowers.map((b): [number, number] => [
      rootOf.get(b.fileSourceContentId as number) as number,
      b.id
    ])
  ];
  const resolved = await resolveRoots(
    db,
    pairs.map(([, other]) => other)
  );
  for (const [root, other] of pairs) {
    const otherRoot = resolved.get(other);
    if (otherRoot === undefined || otherRoot === root) continue;
    const set = neighbors.get(root) ?? new Set<number>();
    set.add(otherRoot);
    neighbors.set(root, set);
  }
  return neighbors;
}

/**
 * 人が結んだ関係（照会ごとの root id の集合。self の root は含めない）。
 * self の採録を鍵の無い作品へ取り込んでいたら、その作品は self にせず linked の一致にする。
 * 加えて、self の作品と取り込み先の家族の作品ファイルの貸し元・借り手。
 * バリアントは root に畳まれるので self 自身になる（linked にならない）。
 */
export async function traceLinks(db: PrismaClient, selves: SelfRef[]): Promise<Array<Set<number>>> {
  const collectedIds = selves.flatMap((s) => (s.collectedId === null ? [] : [s.collectedId]));
  const targets = await collectedTargets(db, collectedIds, false);
  const bases = selves.map((s) => {
    const own = s.contentRootId;
    const t = s.collectedId === null ? [] : (targets.get(s.collectedId) ?? []);
    return { own, roots: uniq([...(own === null ? [] : [own]), ...t]) };
  });
  const neighbors = await fileSourceNeighbors(db, uniq(bases.flatMap((b) => b.roots)));
  return bases.map(({ own, roots }) => {
    const linked = new Set<number>();
    for (const r of roots) {
      linked.add(r);
      for (const n of neighbors.get(r) ?? []) linked.add(n);
    }
    if (own !== null) linked.delete(own);
    return linked;
  });
}
