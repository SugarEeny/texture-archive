import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { findCandidatesFor } from '../../helpers/inbox/matchCandidates';
import { parseCollectedId } from './collectedDto';

/**
 * 採録 1 件に対する類似作品候補 `GET /inbox/collected/:id/candidates`。**何も書かない。**
 *
 * 中身は一括反映の `/inbox/match`（`findMatchCandidates`）と同じ規則
 * （鍵を持つ作品は候補から外す・題名の幹で順位付け）だが、こちらは採録一覧の右パネルが
 * 1件選ぶたびに叩く単品版。`findCandidatesFor` を共有する。
 *
 * スコープは既存の `^/inbox/collected(/|$)` → `inbox:read` の規則がそのまま覆う
 * （`apiScopeRules.ts` に個別ルールを足す必要は無い）。
 */
export function registerCandidatesRoute(router: Router, db: PrismaClient) {
  router.get(
    '/inbox/collected/:id/candidates',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      const candidates = id === null ? null : await findCandidatesFor(db, id);
      if (candidates === null) throw new HttpError(404, '採録が見つかりません');
      res.json({ candidates });
    })
  );
}
