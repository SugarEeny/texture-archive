import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { logger } from '../../helpers/logger';
import { linkAndReflectAccounts } from '../../helpers/inbox/accounts/linkAccounts';
import { applyPlanReflection } from '../../helpers/inbox/plans/applyPlanReflection';
import { syncPlanBanners } from '../../helpers/inbox/plans/syncPlanBanners';
import { reflectProfilesAfterImport } from '../../helpers/inbox/payments/importProposal';
import type {
  PlanConfirmRequest,
  PlanConfirmResponse
} from '../../helpers/inbox/plans/planDtoTypes';
import { shortTextField } from '../../helpers/inbox/schemaFields';

/**
 * プランの確定の口。一覧は `GET /inbox/creators` が返す。
 *
 * - `POST /inbox/plans/confirm`（人が確定する操作なので `master:write`）… 支払先 → クリエイターの対応を覚え、
 *   待っていた届いたプランをまとめてマスタへ登録する。**対応表の upsert と反映は 1 トランザクション**
 *   （反映が落ちたら対応も残さずエラーで返す。人が結果を見て押し直せる）。コミット後に結んだプランへ受け皿の画像を
 *   バナーとして写し、プロフィール（§20）も反映する（どちらも失敗しても成功を返す）。
 *   **対応が同じでも反映はやり直す**（unchanged でも新しく届いた行を結ぶ）。platform / creator が無い・
 *   その支払先に届いたプランが 0 件なら 404（何も書かない）。名前の衝突は応答の `plans.conflicts` で返す。
 */
const confirmSchema = z
  .object({
    platformId: z.number().int().positive(),
    // 決済の payee.externalId / 採録の primaryCreatorExternalId と同じ正規化（trim + NFC）
    creatorExternalId: shortTextField('creatorExternalId'),
    creatorId: z.number().int().positive()
  })
  .strict();

/** 型の相互代入で、zod の本文と境界中立の要求の型（フロントが import する）の一致を固定する */
function assertSameType<A, B>(
  ..._ok: [A] extends [B] ? ([B] extends [A] ? [] : [never]) : [never]
): void {}
assertSameType<z.infer<typeof confirmSchema>, PlanConfirmRequest>();

export function registerPlanCreatorRoutes(router: Router, db: PrismaClient, dataDir: string) {
  router.post(
    '/inbox/plans/confirm',
    asyncHandler(async (req, res) => {
      const parsed = confirmSchema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, '指定が正しくありません');
      const { platformId, creatorExternalId, creatorId } = parsed.data;

      const [platform, creator, planRows] = await Promise.all([
        db.platform.findUnique({ where: { id: platformId }, select: { id: true } }),
        db.creator.findUnique({ where: { id: creatorId }, select: { id: true } }),
        db.collectedPlan.count({ where: { platformId, creatorExternalId } })
      ]);
      if (!platform) throw new HttpError(404, 'プラットフォームが見つかりません');
      if (!creator) throw new HttpError(404, 'クリエイターが見つかりません');
      if (planRows === 0) throw new HttpError(404, '届いたプランが見つかりません');

      const key = {
        platformId_payeeExternalId: { platformId, payeeExternalId: creatorExternalId }
      };
      const { outcome, plans } = await db.$transaction(async (tx) => {
        const existing = await tx.collectedPayeeCreator.findUnique({
          where: key,
          select: { creatorId: true }
        });
        const outcome: PlanConfirmResponse['outcome'] =
          existing === null
            ? 'created'
            : existing.creatorId === creatorId
              ? 'unchanged'
              : 'updated';
        if (outcome !== 'unchanged') {
          await tx.collectedPayeeCreator.upsert({
            where: key,
            create: { platformId, payeeExternalId: creatorExternalId, creatorId },
            update: { creatorId }
          });
        }
        return { outcome, plans: await applyPlanReflection(tx, creatorId) };
      });

      // コミット後。syncPlanBanners は行ごとの失敗を failed に数える（読み出し自体が落ちたら 500 にせず 0 件）
      const banners = await syncPlanBanners(db, dataDir, { creatorId }).catch((err: unknown) => {
        logger.warn('inbox/planConfirm', 'Failed to copy plan banners (confirmation succeeded)', {
          creatorId,
          error: String(err)
        });
        return { written: 0, failed: 0 };
      });
      await reflectProfilesAfterImport(db, dataDir, creatorId);
      await linkAndReflectAccounts(db, dataDir);
      const body: PlanConfirmResponse = { outcome, plans, banners };
      res.json(body);
    })
  );
}
