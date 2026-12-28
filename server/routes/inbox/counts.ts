import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import type { InboxCountsResponse } from '../../helpers/inbox/plans/planDtoTypes';
import { payeeKey } from '../../helpers/inbox/payments/payeeCreator';
import { countPendingCreators } from '../../helpers/inbox/creators/mergeCreatorInbox';
import {
  countPendingPublishers,
  sitePublisherKey
} from '../../helpers/inbox/publisherInbox/mergePublisherInbox';
import { computeCollectedCounts } from './collectedQuery';

/**
 * `GET /inbox/counts`（決済の件数を含むので `money:read`。`apiScopeRules.ts`）。
 * 取り込みの種類ごとの「まだ片付いていない件数」。サイドバーとパンくずのバッジが使う。
 *
 * - metadata … 作品に結ばれていない採録（一覧の「未紐付け」と同じ数え方）
 * - creators … 決済・プラン・プロフィールのどれかが未処理の人の数。全件の案の計算はせず、
 *   軽い 4 クエリから `countPendingCreators` で数える（終了日の案だけの人は数えない）
 * - publishers … 対応表に鍵の無いパブリッシャーのプロフィールの数（`countPendingPublishers`）
 */
export function registerInboxCountsRoute(router: Router, db: PrismaClient) {
  router.get(
    '/inbox/counts',
    asyncHandler(async (_req, res) => {
      const [collected, payments, plans, profiles, remembered, publisherProfiles, sitePublishers] =
        await Promise.all([
          computeCollectedCounts(db, {}),
          db.collectedPayment.findMany({
            where: { contractId: null, skippedAt: null },
            select: { platformId: true, payeeExternalId: true },
            distinct: ['platformId', 'payeeExternalId']
          }),
          db.collectedPlan.findMany({
            where: { planId: null, goneAt: null },
            select: { platformId: true, creatorExternalId: true },
            distinct: ['platformId', 'creatorExternalId']
          }),
          db.collectedCreatorProfile.findMany({
            select: { platformId: true, creatorExternalId: true, reflectedCreatorId: true }
          }),
          db.collectedPayeeCreator.findMany({
            select: { platformId: true, payeeExternalId: true, creatorId: true }
          }),
          db.collectedPublisherProfile.findMany({
            select: { platformId: true, publisherExternalId: true }
          }),
          db.collectedSitePublisher.findMany({
            select: { platformId: true, publisherExternalId: true }
          })
        ]);
      const creators = countPendingCreators({
        pendingPaymentKeys: payments.map((p) => payeeKey(p.platformId, p.payeeExternalId)),
        unregisteredPlanKeys: plans.map((p) => payeeKey(p.platformId, p.creatorExternalId)),
        profiles,
        remembered: new Map(
          remembered.map((r) => [payeeKey(r.platformId, r.payeeExternalId), r.creatorId])
        )
      });
      const publishers = countPendingPublishers({
        profiles: publisherProfiles,
        rememberedKeys: new Set(
          sitePublishers.map((r) => sitePublisherKey(r.platformId, r.publisherExternalId))
        )
      });
      const body: InboxCountsResponse = { metadata: collected.unlinked, creators, publishers };
      res.json(body);
    })
  );
}
