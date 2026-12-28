import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import {
  countDiffGroupScan,
  loadDiffGroupScanCandidates
} from '../../helpers/diffGroups/diffGroupTargets';
import type { PrismaClient } from '../../helpers/prismaClient';

/**
 * 差分グループの走査状況。
 *
 * 候補が 0 件なのが「差分グループを計算する家族が無いから」なのか「まだ走査していない
 * から」なのかは、この件数を見ないと区別できない（`fingerprintStatus.ts` と同じ理由）。
 */
export function createDiffGroupStatusRouter(db: PrismaClient): Router {
  const router = Router();

  router.get(
    '/diff-groups/status',
    asyncHandler(async (_req, res) => {
      const candidates = await loadDiffGroupScanCandidates(db);
      res.json(countDiffGroupScan(candidates));
    })
  );

  return router;
}
