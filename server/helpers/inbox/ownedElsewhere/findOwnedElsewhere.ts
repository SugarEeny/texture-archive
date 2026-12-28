import type { PrismaClient } from '../../prismaClient';
import { classify, mergeVerdicts, rankMatches, type Verdict } from './classifyMatch';
import { collectTargets, type CandidateContext, type Target } from './ownedCandidates';
import { getOwnedCollectedIndex } from './ownedCollectedIndex';
import { getOwnedContentIndex } from './ownedContentIndex';
import type { OwnedElsewhereResult, OwnedMatch, OwnedSelf } from './ownedElsewhereDtoTypes';
import type { OwnedElsewhereWork } from './ownedElsewhereSchema';
import { collectOwned, type OwnedLone } from './ownedFacts';
import { findSelves, foldCollected, resolveRoots, traceLinks, type SelfRef } from './ownedLinks';
import { relatedCollected } from './relatedCollected';
import { relatedContents } from './relatedContents';
import { resolveQueryEntities } from './resolveQueryEntities';
import { titleInfo, type TitleInfo } from './titleCompare';

const flat = <T>(lists: Array<T[] | undefined>): T[] => lists.flatMap((l) => l ?? []);

/** 全照会の出版社・作者の逆引きと、人が結んだ関係を一括で引く */
async function loadRelations(
  db: PrismaClient,
  ent: Awaited<ReturnType<typeof resolveQueryEntities>>,
  kIdx: Awaited<ReturnType<typeof getOwnedCollectedIndex>>,
  selves: SelfRef[]
) {
  const publishers = new Set(ent.flatMap((e) => (e.publisherId === null ? [] : [e.publisherId])));
  const creators = new Set(ent.flatMap((e) => [...e.creatorIds]));
  const [relC, relK, linked] = await Promise.all([
    relatedContents(db, publishers, creators),
    relatedCollected(db, kIdx, publishers, creators),
    traceLinks(db, selves)
  ]);
  return { relC, relK, linked };
}

/** 作品のヒットは root へ、採録は畳み込み先へ。全照会ぶんを 1 回ずつ */
async function loadFolds(
  db: PrismaClient,
  qs: TitleInfo[],
  cIdx: Awaited<ReturnType<typeof getOwnedContentIndex>>,
  kIdx: Awaited<ReturnType<typeof getOwnedCollectedIndex>>,
  rel: Awaited<ReturnType<typeof loadRelations>>,
  selves: SelfRef[]
) {
  const hitIds = [
    ...flat([...rel.relC.byPublisher.values(), ...rel.relC.byCreator.values()]).map((h) => h.id),
    ...qs.flatMap((q) => cIdx.byKey.get(q.key) ?? [])
  ];
  const collectedIds = [
    ...flat([...rel.relK.byPublisher.values(), ...rel.relK.byCreator.values()]),
    ...qs.flatMap((q) => kIdx.byKey.get(q.key) ?? []),
    ...selves.flatMap((s) => (s.collectedId === null ? [] : [s.collectedId]))
  ];
  const [rootOfHit, fold] = await Promise.all([
    resolveRoots(db, hitIds),
    foldCollected(db, collectedIds)
  ]);
  return { rootOfHit, fold };
}

/** 索引に無い root（linked で来た等）の題名を一括で引く */
async function loadMissingInfos(
  db: PrismaClient,
  perQuery: Array<Map<string, Target>>,
  known: Map<number, TitleInfo>
): Promise<Map<number, TitleInfo>> {
  const missing = [
    ...new Set(
      perQuery.flatMap((m) =>
        [...m.values()].filter((t) => t.kind === 'root' && !known.has(t.id)).map((t) => t.id)
      )
    )
  ];
  if (missing.length === 0) return new Map();
  const rows = await db.content.findMany({
    where: { id: { in: missing } },
    select: { id: true, title: true }
  });
  return new Map(rows.map((r) => [r.id, titleInfo(r.title)]));
}

function judge(q: TitleInfo, t: Target): Verdict | null {
  return t.infos
    .map((info) => classify(q, info, t.signals))
    .reduce<Verdict | null>((acc, v) => (v === null ? acc : acc ? mergeVerdicts(acc, v) : v), null);
}

/** 自分自身の欄。作品があればその事実、無ければ採録の事実 1 件 */
function buildSelf(
  s: SelfRef,
  roots: Awaited<ReturnType<typeof collectOwned>>['roots'],
  lone: Map<number, OwnedLone>
): OwnedSelf | null {
  const root = s.contentRootId === null ? undefined : roots.get(s.contentRootId);
  if (root && s.contentRootId !== null) {
    return {
      content: { id: s.contentRootId, title: root.title },
      collectedId: s.collectedId,
      owned: root.owned,
      thumbnailUrl: root.thumbnailUrl
    };
  }
  const one = s.collectedId === null ? undefined : lone.get(s.collectedId);
  if (one && s.collectedId !== null) {
    return {
      content: null,
      collectedId: s.collectedId,
      owned: [one.fact],
      thumbnailUrl: one.thumbnailUrl
    };
  }
  return null;
}

/**
 * 照会（最大 50 件）に対して、別のサイトで持っている作品を探す。入力と同順。
 * 照会ごとの await は無く、DB を引く回数は件数に比例しない。
 */
export async function findOwnedElsewhere(
  db: PrismaClient,
  works: OwnedElsewhereWork[]
): Promise<OwnedElsewhereResult[]> {
  const qs = works.map((w) => titleInfo(w.title));
  const ent = await resolveQueryEntities(db, works);
  const [cIdx, kIdx, selves] = await Promise.all([
    getOwnedContentIndex(db),
    getOwnedCollectedIndex(db),
    findSelves(
      db,
      works.map((w, i) => ({ platformId: ent[i].platformId, externalId: w.externalId }))
    )
  ]);
  const rel = await loadRelations(db, ent, kIdx, selves);
  const { rootOfHit, fold } = await loadFolds(db, qs, cIdx, kIdx, rel, selves);
  const ctx: CandidateContext = { cIdx, kIdx, relC: rel.relC, relK: rel.relK, rootOfHit, fold };

  const perQuery = qs.map((q, i) => collectTargets(q, ent[i], rel.linked[i], selves[i], ctx));
  const extra = await loadMissingInfos(db, perQuery, cIdx.infoById);
  const ranked = perQuery.map((targets, i) => {
    const items = [...targets.values()].flatMap((t) => {
      const own = t.kind === 'root' ? (cIdx.infoById.get(t.id) ?? extra.get(t.id)) : undefined;
      if (t.kind === 'root' && !own) return [];
      const verdict = judge(qs[i], { ...t, infos: own ? [own, ...t.infos] : t.infos });
      return verdict ? [{ id: t.id, verdict, target: t }] : [];
    });
    return rankMatches(items);
  });

  const rootIds = new Set<number>();
  const loneIds = new Set<number>();
  for (const items of ranked) {
    for (const { target } of items) (target.kind === 'root' ? rootIds : loneIds).add(target.id);
  }
  for (const s of selves) {
    if (s.contentRootId !== null) rootIds.add(s.contentRootId);
    if (s.collectedId !== null) loneIds.add(s.collectedId);
  }
  const facts = await collectOwned(db, [...rootIds], [...loneIds]);

  return ranked.map((items, i) => ({
    self: buildSelf(selves[i], facts.roots, facts.lone),
    matches: items.flatMap(({ target, verdict }): OwnedMatch[] => {
      const base = { confidence: verdict.confidence, reasons: verdict.reasons };
      if (target.kind === 'lone') {
        const one = facts.lone.get(target.id);
        if (!one) return [];
        const row = { content: null, collectedId: target.id, owned: [one.fact] };
        return [{ ...base, ...row, thumbnailUrl: one.thumbnailUrl }];
      }
      const root = facts.roots.get(target.id);
      return root
        ? [
            {
              ...base,
              content: { id: target.id, title: root.title },
              collectedId: null,
              owned: root.owned,
              thumbnailUrl: root.thumbnailUrl
            }
          ]
        : [];
    })
  }));
}
