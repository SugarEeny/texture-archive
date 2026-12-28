import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { loadSessionSnapshot } from '../../helpers/stats/loadSessionStats';
import { loadStatsOptions, parseStatsQuery, toSessionAxis } from './params';

/**
 * 閲覧の推移（日 / 月 / 年 / 曜日 / 時間帯）とストリーク。
 *
 * **視聴制限は掛からない**。返すのは時間と件数だけで作品名を含まないため
 * （storage/overview.ts の「合計は全体値・一覧だけ絞る」と同じ切り分け）。
 * 作品名が要る一覧は `/stats/rankings` の担当。
 */
export function createStatsActivityRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/stats/activity',
    asyncHandler(async (req, res) => {
      const query = parseStatsQuery(req);
      // 日境界・読了閾値は設定が正。ここで既定値を作らない
      const options = await loadStatsOptions(dataDir);
      const snapshot = await loadSessionSnapshot(
        db,
        { ...query, granularity: toSessionAxis(query.granularity) },
        options
      );

      res.json({
        scope: query.scope,
        granularity: query.granularity,
        from: query.from.toISOString(),
        to: query.to.toISOString(),
        buckets: snapshot.activity.buckets,
        streak: snapshot.activity.streak,
        totals: snapshot.activity.totals
      });
    })
  );

  return router;
}
