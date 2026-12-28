import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { plansEnvelopeSchema } from '../../helpers/inbox/plans/plansSchema';
import { savePlans } from '../../helpers/inbox/plans/savePlans';

/**
 * 定額支援のプラン一覧（`docs/inbox-extension.md` §18）。
 *
 * - `POST /inbox/plans`（`inbox:write`）: 拡張がクリエイター 1 人ぶんの一覧の全体を投函する。
 *   受け皿（CollectedPlan）へ冪等に溜め、支払先 → クリエイターの対応が分かればプランマスタへ反映する。
 *   画像（バナー）を運ぶので、この口だけ JSON 本文の上限が 16 MiB
 *   （`jsonBodyParsers.ts` の `/api/inbox/plans` 用パーサ。他の `/api/inbox` は 3 MiB のまま）。
 */
export function registerPlanRoutes(router: Router, db: PrismaClient, dataDir: string) {
  router.post(
    '/inbox/plans',
    asyncHandler(async (req, res) => {
      const parsed = plansEnvelopeSchema.safeParse(req.body);
      if (!parsed.success) {
        // 採録・決済と同じく issues をそのまま返す（送り主は拡張で、どの項目がなぜ弾かれたかが要る）
        throw new HttpError(400, 'プラン一覧の形式が正しくありません', {
          issues: parsed.error.issues
        });
      }
      res.json(await savePlans(db, dataDir, parsed.data));
    })
  );
}
