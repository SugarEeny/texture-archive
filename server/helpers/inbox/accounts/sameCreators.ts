import { CREATOR_USAGE_SELECT, creatorUsageCount } from '../../creatorUsage';
import type { PrismaClient } from '../../prismaClient';
import { accountKey, type SplitCreators } from './judgeAccounts';
import { loadAccountJudgement } from './loadAccounts';
import type {
  SameCreatorDto,
  SameCreatorGroupDto,
  SameCreatorReason,
  SameCreatorsResponse,
  SeparateCreatorsRequest
} from './sameCreatorDtoTypes';

/** 全部の 2 人組。id の小さい方を low に入れる（`SeparateCreatorPair` の決まり） */
function pairsOf(creatorIds: readonly number[]): { lowId: number; highId: number }[] {
  const ids = [...new Set(creatorIds)].sort((a, b) => a - b);
  return ids.flatMap((lowId, i) => ids.slice(i + 1).map((highId) => ({ lowId, highId })));
}

const pairKey = ({ lowId, highId }: { lowId: number; highId: number }) => `${lowId}-${highId}`;

function reasonsOf(
  { accounts, claims }: SplitCreators,
  platformNames: ReadonlyMap<number, string>
): SameCreatorReason[] {
  const creatorOf = new Map(accounts.map((a) => [accountKey(a), a.creatorId]));
  const reasons = new Map<string, SameCreatorReason>();
  let linked = false;
  for (const { from, to, basis } of claims) {
    // 同じクリエイターの中のつながりは、2 人が同じ人である理由にならない
    const owner = creatorOf.get(accountKey(from));
    if (owner !== undefined && owner === creatorOf.get(accountKey(to))) continue;
    if (basis === 'link') {
      linked = true;
      continue;
    }
    const fromPlatform = platformNames.get(from.platformId) ?? '';
    const toPlatform = platformNames.get(to.platformId) ?? '';
    reasons.set(`${from.platformId}-${to.platformId}`, { basis, fromPlatform, toPlatform });
  }
  return [...reasons.values(), ...(linked ? [{ basis: 'link' as const }] : [])];
}

async function loadCreators(db: PrismaClient, ids: number[]) {
  const rows = await db.creator.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      distinguishingText: true,
      iconPath: true,
      _count: { select: CREATOR_USAGE_SELECT },
      // ここに orderBy を付けると、Prisma が人数分の id を分割せず、人数が変数の上限に縛られる
      payeeLinks: {
        select: {
          id: true,
          platformId: true,
          payeeExternalId: true,
          platform: { select: { name: true } }
        }
      }
    }
  });
  return new Map(rows.map((row) => [row.id, row]));
}

/** 同じ人のはずなのに別々のクリエイターになっている組と、「別の人」と決めた組。何も書かない */
export async function loadSameCreators(db: PrismaClient): Promise<SameCreatorsResponse> {
  const nameSelect = { select: { id: true, name: true, distinguishingText: true } } as const;
  const [{ split }, separated, platforms] = await Promise.all([
    loadAccountJudgement(db),
    db.separateCreatorPair.findMany({
      select: { lowId: true, highId: true, low: nameSelect, high: nameSelect },
      orderBy: [{ createdAt: 'desc' }, { lowId: 'asc' }, { highId: 'asc' }]
    }),
    db.platform.findMany({ select: { id: true, name: true } })
  ]);
  const decided = new Set(separated.map(pairKey));
  const open = split.flatMap((group) => {
    // まだ決めていない組に入っている人だけを出す
    const pairs = pairsOf(group.creatorIds).filter((pair) => !decided.has(pairKey(pair)));
    const members = [...new Set(pairs.flatMap(({ lowId, highId }) => [lowId, highId]))];
    return members.length === 0 ? [] : [{ group, members }];
  });

  const creators = await loadCreators(db, [...new Set(open.flatMap(({ members }) => members))]);
  const platformNames = new Map(platforms.map(({ id, name }) => [id, name]));
  const groups = open.map(({ group, members }): SameCreatorGroupDto => {
    const evidence = new Set(group.accounts.map(accountKey));
    const rows = members.flatMap((id): SameCreatorDto[] => {
      const row = creators.get(id);
      if (!row) return [];
      const { _count, payeeLinks, ...creator } = row;
      payeeLinks.sort((a, b) => a.id - b.id);
      const accounts = payeeLinks.map(({ platformId, payeeExternalId: externalId, platform }) => ({
        platformName: platform.name,
        externalId,
        evidence: evidence.has(accountKey({ platformId, externalId }))
      }));
      return [{ ...creator, usageCount: creatorUsageCount(_count), accounts }];
    });
    rows.sort((a, b) => b.usageCount - a.usageCount || a.id - b.id);
    return { creators: rows, reasons: reasonsOf(group, platformNames) };
  });
  return {
    // 読んでいる間に統合・削除されて 1 人になった組は出さない
    groups: groups.filter((group) => group.creators.length > 1),
    separated: separated.map(({ low, high }) => [low, high])
  };
}

/** 選んだ人どうしを「別の人」にする / もう一度案内に出す。クリエイターが欠けていれば何も書かず false */
export async function setCreatorsSeparate(
  db: PrismaClient,
  { creatorIds, separate }: SeparateCreatorsRequest
): Promise<boolean> {
  const pairs = pairsOf(creatorIds);
  if (!separate) {
    await db.separateCreatorPair.deleteMany({ where: { OR: pairs } });
    return true;
  }
  return db.$transaction(async (tx) => {
    const ids = [...new Set(creatorIds)];
    if ((await tx.creator.count({ where: { id: { in: ids } } })) !== ids.length) return false;
    for (const pair of pairs) {
      await tx.separateCreatorPair.upsert({
        where: { lowId_highId: pair },
        create: pair,
        update: {}
      });
    }
    return true;
  });
}
