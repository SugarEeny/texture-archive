import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { aggregateTransfer } from '../../helpers/stats/aggregateTransfer';
import { buildStatsCacheKey, getCachedStat } from '../../helpers/stats/statsCache';
import { loadStatsOptions, parseStatsQuery } from './params';

/**
 * 通信量。何にバイトを使ったか（動画 / ページ画像 / サムネ …）の内訳を返す。
 *
 * 作品名を含まないため視聴制限は掛からない。scope=me は自分の userId ぶんだけ、
 * scope=all は認証前・静的配信ぶん（userId='-'）も含む全体値。
 */
export function createStatsTransferRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/stats/transfer',
    asyncHandler(async (req, res) => {
      const query = parseStatsQuery(req);
      const { dayOptions } = await loadStatsOptions(dataDir);
      const result = await getCachedStat(
        buildStatsCacheKey('transfer', query.keyParts),
        () =>
          aggregateTransfer(
            db,
            { from: query.from, to: query.to, userId: query.userId },
            query.granularity,
            dayOptions
          ),
        { force: query.force }
      );

      res.json({
        scope: query.scope,
        granularity: query.granularity,
        from: query.from.toISOString(),
        to: query.to.toISOString(),
        ...result
      });
    })
  );

  return router;
}
