import type { PrismaClient } from '../../prismaClient';
import { formatAcquiredAtOutput } from '../../priceRecordAcquiredAt';
import type { OwnedFact } from './ownedElsewhereDtoTypes';
import { foldCollected } from './ownedLinks';
import { buildCollectedThumbnailUrl } from '../../../routes/inbox/collectedDto';
import { buildOwnedContentThumbnailUrl } from '../../../routes/inbox/ownedElsewhereThumbnail';

export interface OwnedRoot {
  title: string;
  /** 作品一覧と同じ絵（`thumbnailPath` のある作品だけ）。無ければ null */
  thumbnailUrl: string | null;
  owned: OwnedFact[];
}

/** 単独の採録の購入 1 件と、その採録のサムネイル */
export interface OwnedLone {
  fact: OwnedFact;
  thumbnailUrl: string | null;
}

export interface CollectedOwnedFacts {
  roots: Map<number, OwnedRoot>;
  /** 単独の採録（作品に畳まれない）→ 購入 1 件 */
  lone: Map<number, OwnedLone>;
}

const uniq = <T>(values: T[]): T[] => [...new Set(values)];

/** 新しい順。購入日の無い事実は最後 */
function byNewest(a: OwnedFact, b: OwnedFact): number {
  const av = a.purchasedAt === null ? -Infinity : Date.parse(a.purchasedAt);
  const bv = b.purchasedAt === null ? -Infinity : Date.parse(b.purchasedAt);
  return bv - av;
}

interface CollectedFactRow {
  id: number;
  platformId: number;
  priceRecordId: string | null;
  purchasedAt: Date | null;
  purchasedTimeKnown: boolean;
  thumbnailPath: string | null;
}

/** root の家族（root と子）の作品。金額は読まない */
async function loadFamily(db: PrismaClient, rootIds: number[]) {
  if (rootIds.length === 0) return [];
  return db.content.findMany({
    where: { OR: [{ id: { in: rootIds } }, { parentContentId: { in: rootIds } }], deletedAt: null },
    select: {
      id: true,
      title: true,
      parentContentId: true,
      platformId: true,
      externalId: true,
      articleCollectedId: true,
      thumbnailPath: true
    }
  });
}

/** 家族に紐付きうる、購入のある採録の候補（掛け合わせで多めに引く。畳み込み先は呼び出し側で検証する） */
async function loadCollectedCandidates(
  db: PrismaClient,
  family: Awaited<ReturnType<typeof loadFamily>>,
  priceIds: string[],
  loneIds: number[]
): Promise<CollectedFactRow[]> {
  const known = family.filter((f) => f.platformId !== null && f.externalId !== null);
  const articleIds = family.flatMap((f) =>
    f.articleCollectedId === null ? [] : [f.articleCollectedId]
  );
  return db.collectedMetadata.findMany({
    where: {
      purchasedAt: { not: null },
      OR: [
        { id: { in: loneIds } },
        { id: { in: articleIds } },
        { priceRecordId: { in: priceIds } },
        {
          platformId: { in: uniq(known.map((f) => f.platformId as number)) },
          externalId: { in: uniq(known.map((f) => f.externalId as string)) }
        },
        { fileSets: { some: { importedContentId: { in: family.map((f) => f.id) } } } }
      ]
    },
    // 金額の列（price / currency）は読まない
    select: {
      id: true,
      platformId: true,
      priceRecordId: true,
      purchasedAt: true,
      purchasedTimeKnown: true,
      thumbnailPath: true
    }
  });
}

/**
 * 所持の事実を集める。root ごとに、家族の支払い済みの価格記録（定額支援の行は除く）と
 * 畳まれる採録の購入を出す。採録の priceRecordId が指す価格記録は採録と同じ購入なので、
 * 価格記録の方を落とす。事実の無い root は購入日 null の 1 件。金額は返さない。
 */
export async function collectOwned(
  db: PrismaClient,
  rootIds: number[],
  loneCollectedIds: number[]
): Promise<CollectedOwnedFacts> {
  const family = await loadFamily(db, rootIds);
  const familyIds = family.map((f) => f.id);
  const prices =
    familyIds.length === 0
      ? []
      : await db.priceRecord.findMany({
          where: { contentId: { in: familyIds } },
          select: {
            id: true,
            contentId: true,
            priceType: true,
            subscriptionPlanId: true,
            acquiredAt: true,
            acquiredTimeKnown: true
          }
        });
  const candidates =
    familyIds.length === 0 && loneCollectedIds.length === 0
      ? []
      : await loadCollectedCandidates(
          db,
          family,
          prices.map((p) => p.id),
          loneCollectedIds
        );
  const folded = await foldCollected(
    db,
    candidates.map((c) => c.id)
  );
  const platformIds = uniq([
    ...family.flatMap((f) => (f.platformId === null ? [] : [f.platformId])),
    ...candidates.map((c) => c.platformId)
  ]);
  const platforms =
    platformIds.length === 0
      ? []
      : await db.platform.findMany({
          where: { id: { in: platformIds } },
          select: { id: true, name: true }
        });
  const nameOf = new Map(platforms.map((p) => [p.id, p.name]));
  const platformName = (id: number | null): string | null =>
    id === null ? null : (nameOf.get(id) ?? null);
  const collectedFact = (c: CollectedFactRow): OwnedFact => ({
    platform: platformName(c.platformId),
    purchasedAt:
      c.purchasedAt === null ? null : formatAcquiredAtOutput(c.purchasedAt, c.purchasedTimeKnown)
  });

  const rootOf = new Map(family.map((f) => [f.id, f.parentContentId ?? f.id]));
  const platformOfContent = new Map(family.map((f) => [f.id, f.platformId]));
  const dupPriceIds = new Set(
    candidates.flatMap((c) => (c.priceRecordId === null ? [] : [c.priceRecordId]))
  );
  const facts = new Map<number, OwnedFact[]>(rootIds.map((id) => [id, []]));
  for (const p of prices) {
    const root = rootOf.get(p.contentId);
    if (root === undefined || p.priceType !== 'paid' || p.subscriptionPlanId !== null) continue;
    if (dupPriceIds.has(p.id)) continue;
    facts.get(root)?.push({
      platform: platformName(platformOfContent.get(p.contentId) ?? null),
      purchasedAt: formatAcquiredAtOutput(p.acquiredAt, p.acquiredTimeKnown)
    });
  }
  const lone = new Map<number, OwnedLone>();
  const loneSet = new Set(loneCollectedIds);
  for (const c of candidates) {
    const root = folded.get(c.id);
    if (root !== undefined) facts.get(root)?.push(collectedFact(c));
    // 単独として頼まれた採録は、作品に畳まれていても事実を返す（self の採録が候補の作品に畳まれる場合）
    if (loneSet.has(c.id)) {
      const thumbnailUrl = c.thumbnailPath === null ? null : buildCollectedThumbnailUrl(c.id);
      lone.set(c.id, { fact: collectedFact(c), thumbnailUrl });
    }
  }
  const roots = new Map<number, OwnedRoot>();
  for (const f of family) {
    if (f.id !== (f.parentContentId ?? f.id) || !facts.has(f.id)) continue;
    const owned = (facts.get(f.id) ?? []).sort(byNewest);
    roots.set(f.id, {
      title: f.title,
      thumbnailUrl: f.thumbnailPath === null ? null : buildOwnedContentThumbnailUrl(f.id),
      owned:
        owned.length > 0 ? owned : [{ platform: platformName(f.platformId), purchasedAt: null }]
    });
  }
  return { roots, lone };
}
