import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { serverEvents } from '../../helpers/serverEvents/serverEventHub';
import type { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { loadApplyTargetIds, buildApplyPlan } from '../../helpers/inbox/applyPlan';
import {
  APPLY_STEP_COSTS,
  APPLY_TASK_ID,
  APPLY_TASK_LABEL,
  runApplyTask
} from '../../helpers/inbox/runApply';

/**
 * 採録の一括反映。**計画（plan）は何も書かない**、実際に書くのはバックグラウンドタスク
 * （apply）だけ。2 つのエンドポイントに分けるのは `routes/masterCsv.ts` と同じ流儀で、
 * どちらも書き込み側と同じ `buildApplyPlan` を通すので「下見は通ったのに実行で結果が違う」
 * が起きない。
 *
 * **スコープは両方 `contents:write`**（`apiScopeRules.ts`）。下見も含めて拡張の
 * 収集プリセット（inbox:*）では叩けない —— どの作品のどの欄を上書きするかは人の判断であって、
 * 拡張へ渡してよい権限ではないため。
 */

const applyFieldSwitchesSchema = z
  .object({
    title: z.boolean(),
    publisher: z.boolean(),
    series: z.boolean(),
    volNumber: z.boolean(),
    releaseDate: z.boolean(),
    url: z.boolean(),
    contentType: z.boolean(),
    maturityRating: z.boolean(),
    tags: z.boolean(),
    creators: z.boolean(),
    price: z.boolean(),
    description: z.boolean(),
    thumbnail: z.boolean()
  })
  .strict();

const applyOptionsSchema = z
  .object({
    fields: applyFieldSwitchesSchema,
    overwrite: z.boolean()
  })
  .strict();

const applyFilterSchema = z
  .object({
    platform: z.string().optional(),
    unimportedPurchaseOnly: z.boolean().optional()
  })
  .strict();

const applyPlanBodySchema = z
  .object({
    filter: applyFilterSchema,
    options: applyOptionsSchema,
    offset: z.number().int().min(0).optional(),
    limit: z.number().int().positive().optional()
  })
  .strict();

const applyBodySchema = z
  .object({
    filter: applyFilterSchema,
    options: applyOptionsSchema,
    /** 上書きモードでは必須（true 固定）。既定モードでは指定どおりに従う */
    backup: z.boolean()
  })
  .strict();

/**
 * 一覧と同じ丸め方（`routes/inbox/paging.ts` の流儀）。400 にはせず丸める。
 * `resolveLimit` を export しているのは、実 DB で 500 件規模を作ると
 * `buildApplyPlan` の作品突き合わせ（OR 連鎖）が SQLite の変数上限に当たるため
 * （`server/helpers/inbox/linkedContents.ts` の JSDoc に既知課題として記載）、
 * 丸めの境界値はここを直接呼んでテストする
 */
export const PLAN_PAGE_LIMITS = { defaultLimit: 100, maxLimit: 500 } as const;

export function resolveLimit(raw: number | undefined): number {
  if (raw === undefined) return PLAN_PAGE_LIMITS.defaultLimit;
  return Math.min(raw, PLAN_PAGE_LIMITS.maxLimit);
}

export function registerApplyRoutes(
  router: Router,
  db: PrismaClient,
  dataDir: string,
  registry: BackgroundTaskRegistry
): void {
  router.post(
    '/inbox/apply/plan',
    asyncHandler(async (req, res) => {
      const parsed = applyPlanBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
      }
      const { filter, options, offset = 0 } = parsed.data;
      const limit = resolveLimit(parsed.data.limit);

      const ids = await loadApplyTargetIds(db, filter);
      const pageIds = ids.slice(offset, offset + limit);
      const planned = await buildApplyPlan(db, { ids: pageIds, options });

      res.json({ total: ids.length, offset, rows: planned.map((p) => p.plan) });
    })
  );

  router.post(
    '/inbox/apply',
    asyncHandler(async (req, res) => {
      const parsed = applyBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
      }
      const { filter, options, backup } = parsed.data;

      // 上書きモードで控えを取らないまま作品を書き換えられるようにしない
      if (options.overwrite && !backup) {
        throw new HttpError(400, '上書きモードではバックアップが必須です');
      }

      const ids = await loadApplyTargetIds(db, filter);

      // 同じ種類が走っていれば registry が 409 を投げる
      const task = registry.start(
        // costs を渡さないと ETA が常に null になる（etaEstimate は宣言のある step だけ見積もる）
        { id: APPLY_TASK_ID, label: APPLY_TASK_LABEL, costs: APPLY_STEP_COSTS },
        async (ctx) => {
          try {
            return await runApplyTask(ctx, db, dataDir, ids, options, backup);
          } finally {
            // 成功・失敗・中断のどれでも件数が動いている。origin は渡さない（自分の反映でも帯を出す）
            serverEvents.publish('inbox');
          }
        }
      );

      res.status(202).json({ taskId: task.id });
    })
  );
}
