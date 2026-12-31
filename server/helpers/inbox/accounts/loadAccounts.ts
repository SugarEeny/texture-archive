import { findPlatformByName } from '../../platformLookup';
import type { PrismaClient } from '../../prismaClient';
import { judgeAccounts, type AccountClaim, type AccountJudgement } from './judgeAccounts';

/** 届いた「同じ人のアカウント」。まだマスタに無いサイトのものは除く（登録された後の判定で拾う） */
async function loadAccountClaims(db: PrismaClient): Promise<AccountClaim[]> {
  const rows = await db.collectedCreatorAccount.findMany({
    select: {
      platformName: true,
      externalId: true,
      basis: true,
      profile: { select: { platformId: true, creatorExternalId: true } }
    },
    orderBy: { id: 'asc' }
  });
  const names = [...new Set(rows.map((row) => row.platformName))];
  const found = await Promise.all(names.map((name) => findPlatformByName(db, name)));
  const platformIds = new Map(names.map((name, i) => [name, found[i]?.id]));
  return rows.flatMap(({ platformName, externalId, basis, profile }) => {
    const platformId = platformIds.get(platformName);
    if (platformId === undefined) return [];
    return [
      {
        from: { platformId: profile.platformId, externalId: profile.creatorExternalId },
        to: { platformId, externalId },
        basis: basis === 'site' ? 'site' : 'link'
      }
    ];
  });
}

/** 届いた材料と今の対応表から、同じ人かを判定する。何も書かない */
export async function loadAccountJudgement(db: PrismaClient): Promise<AccountJudgement> {
  const claims = await loadAccountClaims(db);
  if (claims.length === 0) return { toLink: [], hints: [], split: [] };
  const mappings = await db.collectedPayeeCreator.findMany({
    select: { platformId: true, payeeExternalId: true, creatorId: true }
  });
  return judgeAccounts(
    claims,
    mappings.map(({ payeeExternalId, ...m }) => ({ ...m, externalId: payeeExternalId }))
  );
}
