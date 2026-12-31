import type { PrismaClient } from '../../prismaClient';
import { parseUrlList } from '../creatorProfiles/reflectCreatorProfiles';
import type { CreatorCandidateVia } from '../payments/paymentDtoTypes';
import { accountKey, type AccountRef } from './judgeAccounts';
import { linkKeyOf } from './linkKey';
import { loadAccountJudgement } from './loadAccounts';

/** 同じリンクを持つ人がこれより多ければ、個人のものではない（イベントや共同サイトのページなど） */
const MAX_SHARED_LINK_CREATORS = 3;

export interface CreatorHint {
  creatorId: number;
  via: Extract<CreatorCandidateVia, 'account' | 'link'>;
}

/** リンクの鍵 → そのリンクを持つクリエイター */
async function loadCreatorsByLink(db: PrismaClient): Promise<Map<string, Set<number>>> {
  const rows = await db.creatorLink.findMany({
    select: { creatorId: true, url: true },
    orderBy: { id: 'asc' }
  });
  const byLink = new Map<string, Set<number>>();
  for (const { creatorId, url } of rows) {
    const key = linkKeyOf(url);
    if (key === null) continue;
    const ids = byLink.get(key);
    if (ids) ids.add(creatorId);
    else byLink.set(key, new Set([creatorId]));
  }
  return byLink;
}

/**
 * 対応のまだ無いアカウントについて、名前以外の手がかりがあるクリエイターを引く。鍵は `accountKey`。
 * 人に見せる候補のためだけのもので、自動の対応付けには使わない。
 */
export async function loadCreatorHints(
  db: PrismaClient,
  accounts: readonly AccountRef[]
): Promise<Map<string, CreatorHint[]>> {
  const hints = new Map<string, CreatorHint[]>();
  if (accounts.length === 0) return hints;
  const wanted = new Set(accounts.map(accountKey));
  const platformIds = [...new Set(accounts.map((a) => a.platformId))];
  const add = (key: string, hint: CreatorHint) => {
    if (!wanted.has(key)) return;
    const list = hints.get(key) ?? [];
    if (!list.some((h) => h.creatorId === hint.creatorId)) hints.set(key, [...list, hint]);
  };

  const [judgement, profiles, creatorsByLink] = await Promise.all([
    loadAccountJudgement(db),
    db.collectedCreatorProfile.findMany({
      where: { links: { not: null }, platformId: { in: platformIds } },
      select: { id: true, platformId: true, creatorExternalId: true, links: true }
    }),
    loadCreatorsByLink(db)
  ]);
  for (const { creatorId, ...account } of [...judgement.toLink, ...judgement.hints]) {
    add(accountKey(account), { creatorId, via: 'account' });
  }
  for (const profile of profiles) {
    const key = accountKey({
      platformId: profile.platformId,
      externalId: profile.creatorExternalId
    });
    if (!wanted.has(key)) continue;
    for (const url of parseUrlList(profile.links, 'links', profile.id)) {
      const linkKey = linkKeyOf(url);
      const ids = linkKey === null ? undefined : creatorsByLink.get(linkKey);
      if (!ids || ids.size > MAX_SHARED_LINK_CREATORS) continue;
      for (const creatorId of ids) add(key, { creatorId, via: 'link' });
    }
  }
  return hints;
}
