import type { PrismaClient } from '../../prismaClient';
import { PAYMENT_SELECT } from '../../../routes/inbox/payments';
import { loadPayeeAggregates } from '../payments/payeeAggregates';
import { payeeKey, resolvePayeeCreators, type PayeeRef } from '../payments/payeeCreator';
import { loadPlanCreatorGroups } from '../plans/planCreators';
import type { CreatorInboxItem } from './creatorInboxDtoTypes';
import { mergeCreatorInbox, type MergeProfileRow } from './mergeCreatorInbox';

/**
 * `GET /inbox/creators` の中身。決済・プラン・プロフィールを独立に読み出して（`Promise.all`）、
 * クリエイターの対応の解決は和集合の全員分で 1 回だけかけ、`mergeCreatorInbox` で束ねる。
 * `today` は統計設定の TZ での今日 `YYYY-MM-DD`（決済の案の判定に使う。呼び出し側が作る）。
 */
export async function loadCreatorInbox(
  db: PrismaClient,
  today: string
): Promise<CreatorInboxItem[]> {
  const [payees, plans, profileRows] = await Promise.all([
    db.collectedPayment
      .findMany({
        select: PAYMENT_SELECT,
        orderBy: [{ paidDay: 'asc' }, { paidAt: 'asc' }, { id: 'asc' }]
      })
      .then((rows) => loadPayeeAggregates(db, rows, today)),
    loadPlanCreatorGroups(db),
    db.collectedCreatorProfile.findMany({
      select: {
        id: true,
        platformId: true,
        platform: { select: { name: true } },
        creatorExternalId: true,
        name: true,
        lastSeenAt: true,
        reflectedCreatorId: true
      }
    })
  ]);
  const profiles: MergeProfileRow[] = profileRows.map(({ platform, ...r }) => ({
    ...r,
    platform: platform.name
  }));

  // 候補を引く名前は表示名と同じ優先順（プロフィール → プラン → 決済）。後から入れたものが勝つ
  const refs = new Map<string, PayeeRef>();
  const put = (platformId: number, externalId: string, name: string) =>
    refs.set(payeeKey(platformId, externalId), {
      platformId,
      payeeExternalId: externalId,
      payeeName: name
    });
  for (const p of payees) put(p.platformId, p.payeeExternalId, p.payeeName);
  for (const p of plans) put(p.platformId, p.creatorExternalId, p.creatorName);
  for (const p of profiles) put(p.platformId, p.creatorExternalId, p.name);

  const resolved = await resolvePayeeCreators(db, [...refs.values()]);
  return mergeCreatorInbox({ payees, plans, profiles, resolved });
}
