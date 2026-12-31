import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { logger } from '../../helpers/logger';
import { linkAndReflectAccounts } from '../../helpers/inbox/accounts/linkAccounts';
import { applyPlanReflection } from '../../helpers/inbox/plans/applyPlanReflection';
import { syncPlanBanners } from '../../helpers/inbox/plans/syncPlanBanners';
import { reflectProfileRow } from '../../helpers/inbox/creatorProfiles/reflectCreatorProfiles';
import { shortTextField } from '../../helpers/inbox/schemaFields';
import { loadCreatorInbox } from '../../helpers/inbox/creators/loadCreatorInbox';
import type {
  CreatorConfirmRequest,
  CreatorConfirmResponse,
  CreatorInboxResponse,
  CreatorProfileReflectionDto
} from '../../helpers/inbox/creators/creatorInboxDtoTypes';
import { toCalendarDay } from '../../helpers/stats/subscriptionBilling';
import { loadStatsSettings, toDayOptions } from '../stats/params';

/**
 * `GET /inbox/creators`（決済の額を含むので `money:read`。`apiScopeRules.ts`）。
 * 決済・プラン・プロフィールを「サイト上のクリエイター」単位に束ねた一覧。
 * 束ね・並びは `mergeCreatorInbox`、読み出しは `loadCreatorInbox`。
 *
 * `POST /inbox/creators/confirm`（人が確定する操作なので `master:write`）… `POST /inbox/plans/confirm` と同じ規則。
 * 支払先 → クリエイターの対応を覚え（対応表の upsert と待っていたプランの登録は 1 トランザクション）、
 * コミット後にバナーとプロフィール（§20）を反映する（どちらも失敗しても成功を返す）。
 * **対応が同じでも反映はやり直す**。platform / creator が無い・鍵に決済もプランもプロフィールも無ければ 404（何も書かない）。
 */
const confirmSchema = z
  .object({
    platformId: z.number().int().positive(),
    // 決済の payee.externalId / プランの creator.externalId と同じ正規化（trim + NFC）
    externalId: shortTextField('externalId'),
    creatorId: z.number().int().positive()
  })
  .strict();

/** 型の相互代入で、zod の本文と境界中立の要求の型（フロントが import する）の一致を固定する */
function assertSameType<A, B>(
  ..._ok: [A] extends [B] ? ([B] extends [A] ? [] : [never]) : [never]
): void {}
assertSameType<z.infer<typeof confirmSchema>, CreatorConfirmRequest>();

export function registerCreatorInboxRoutes(router: Router, db: PrismaClient, dataDir: string) {
  router.get(
    '/inbox/creators',
    asyncHandler(async (_req, res) => {
      const stats = await loadStatsSettings(dataDir);
      const today = toCalendarDay(new Date(), toDayOptions(stats));
      const body: CreatorInboxResponse = { items: await loadCreatorInbox(db, today) };
      res.json(body);
    })
  );

  router.post(
    '/inbox/creators/confirm',
    asyncHandler(async (req, res) => {
      const parsed = confirmSchema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, '指定が正しくありません');
      const { platformId, externalId, creatorId } = parsed.data;

      const [platform, creator, payments, plans, profile] = await Promise.all([
        db.platform.findUnique({ where: { id: platformId }, select: { id: true } }),
        db.creator.findUnique({ where: { id: creatorId }, select: { id: true } }),
        db.collectedPayment.count({ where: { platformId, payeeExternalId: externalId } }),
        db.collectedPlan.count({ where: { platformId, creatorExternalId: externalId } }),
        db.collectedCreatorProfile.findUnique({
          where: { platformId_creatorExternalId: { platformId, creatorExternalId: externalId } }
        })
      ]);
      if (!platform) throw new HttpError(404, 'プラットフォームが見つかりません');
      if (!creator) throw new HttpError(404, 'クリエイターが見つかりません');
      if (payments === 0 && plans === 0 && !profile) {
        throw new HttpError(404, '届いた決済・プラン・プロフィールが見つかりません');
      }

      const key = { platformId_payeeExternalId: { platformId, payeeExternalId: externalId } };
      const { outcome, plans: planResult } = await db.$transaction(async (tx) => {
        const existing = await tx.collectedPayeeCreator.findUnique({
          where: key,
          select: { creatorId: true }
        });
        const outcome: CreatorConfirmResponse['outcome'] =
          existing === null
            ? 'created'
            : existing.creatorId === creatorId
              ? 'unchanged'
              : 'updated';
        if (outcome !== 'unchanged') {
          await tx.collectedPayeeCreator.upsert({
            where: key,
            create: { platformId, payeeExternalId: externalId, creatorId },
            update: { creatorId }
          });
        }
        return { outcome, plans: await applyPlanReflection(tx, creatorId) };
      });

      // コミット後。どちらも失敗を握って成功を返す（人が押し直せる）
      const banners = await syncPlanBanners(db, dataDir, { creatorId }).catch((err: unknown) => {
        logger.warn(
          'inbox/creatorConfirm',
          'Failed to copy plan banners (confirmation succeeded)',
          {
            creatorId,
            error: String(err)
          }
        );
        return { written: 0, failed: 0 };
      });
      const reflection = profile ? await reflectProfileRow(db, dataDir, profile, creatorId) : null;
      const profileOut: CreatorProfileReflectionDto | null = reflection && {
        icon: reflection.icon.status,
        cover: reflection.cover.status,
        adult: reflection.adult,
        linksAdded: reflection.links.added
      };
      await linkAndReflectAccounts(db, dataDir);
      const body: CreatorConfirmResponse = {
        outcome,
        plans: planResult,
        banners,
        profile: profileOut
      };
      res.json(body);
    })
  );
}
