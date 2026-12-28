import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../helpers/asyncHandler';
import type { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { computeAndPersistDiffGroups } from '../../helpers/diffGroups/computeDiffGroups';
import {
  loadDiffGroupScanCandidates,
  selectDiffGroupScanTargets
} from '../../helpers/diffGroups/diffGroupTargets';
import {
  DIFF_GROUP_SCAN_LABEL,
  DIFF_GROUP_SCAN_STEP_COSTS,
  DIFF_GROUP_SCAN_TASK_ID,
  runDiffGroupScan
} from '../../helpers/diffGroups/runDiffGroupScan';
import { HttpError } from '../../helpers/HttpError';
import type { PrismaClient } from '../../helpers/prismaClient';

/**
 * 差分グループの全件走査。
 *
 * 未走査の家族（`diffGroupTargets.ts` の候補）をまとめて計算する。開始だけをここに
 * 置く（未走査件数は `status.ts`、進捗の取得・中断・破棄は `/background-tasks` 側）。
 * 開始の引数（includeEdited / limit）はタスク固有なので共通化しない。
 */

const backfillBodySchema = z
  .object({
    /** 既定 false。人が手直しした家族を巻き込むと、直した並びが自動計算で上書きされる */
    includeEdited: z.boolean().optional(),
    limit: z.number().int().min(1).optional()
  })
  .strict();

export function createDiffGroupBackfillRouter(
  db: PrismaClient,
  dataDir: string,
  registry: BackgroundTaskRegistry
): Router {
  const router = Router();

  router.post(
    '/diff-groups/backfill',
    asyncHandler(async (req, res) => {
      const parsed = backfillBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
      }
      const { includeEdited = false, limit } = parsed.data;

      const candidates = await loadDiffGroupScanCandidates(db);
      const targets = selectDiffGroupScanTargets(candidates, { includeEdited, limit });

      // 対象が無ければタスクにしない。走らない空のタスクが一覧に残る方が紛らわしい
      if (targets.length === 0) {
        res.json({ task: null, targets: 0 });
        return;
      }

      // 同じ走査が走っていれば registry が 409 を投げる
      const task = registry.start(
        {
          id: DIFF_GROUP_SCAN_TASK_ID,
          label: DIFF_GROUP_SCAN_LABEL,
          costs: DIFF_GROUP_SCAN_STEP_COSTS
        },
        (ctx) =>
          runDiffGroupScan(ctx, targets, async (target) => {
            const result = await computeAndPersistDiffGroups(db, dataDir, target.rootId);
            return result === null
              ? { groups: 0, truncated: false }
              : { groups: result.groups.length, truncated: result.truncated };
          })
      );

      // 待たせない。進捗は /background-tasks で取る
      res.status(202).json({ task, targets: targets.length });
    })
  );

  return router;
}
