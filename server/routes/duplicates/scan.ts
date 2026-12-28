import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { loadPairBriefs } from '../../helpers/duplicates/loadPairBriefs';
import { scanDuplicates } from '../../helpers/duplicates/scanDuplicates';
import type { PrismaClient } from '../../helpers/prismaClient';
import { requireScope } from '../../middleware/accessScope';

/** 一度に返す候補ペアの既定上限 */
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

export function createDuplicateScanRouter(db: PrismaClient): Router {
  const router = Router();

  router.get(
    '/duplicates',
    asyncHandler(async (req, res) => {
      const scope = requireScope(req);
      const limit = parseLimit(req.query.limit);
      const { pairs, stats } = await scanDuplicates(db, { scope, limit });

      const briefs = await loadPairBriefs(db, [...new Set(pairs.flatMap((p) => [p.a, p.b]))]);
      const items = pairs.flatMap((p) => {
        const a = briefs.get(p.a);
        const b = briefs.get(p.b);
        // 走査中に消された作品は黙って落とす
        if (a === undefined || b === undefined) return [];
        return [
          {
            a,
            b,
            kind: p.kind,
            hits: p.hits,
            matched: p.matched,
            compared: p.compared,
            ratio: p.ratio,
            verified: p.verified,
            reason: p.reason,
            samePlatform: p.samePlatform
          }
        ];
      });

      res.json({ pairs: items, stats });
    })
  );

  return router;
}

function parseLimit(raw: unknown): number {
  const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_LIMIT;
  return Math.min(parsed, MAX_LIMIT);
}
