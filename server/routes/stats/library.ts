import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import {
  aggregateLibrarySnapshot,
  loadLibrarySnapshot
} from '../../helpers/stats/loadLibraryStats';
import type { LibraryGrowthPoint } from '../../helpers/stats/aggregateLibrary';
import { toStatMonth, type StatDayOptions } from '../../helpers/stats/dayBoundary';
import { loadStatsOptions, parseStatsQuery } from './params';

/**
 * 蔵書の内訳。種別ごとの作品数 / 容量 / 長さ、成長曲線、取得形態。
 *
 * **`from` / `to` は成長曲線の切り出しにしか効かない。** 蔵書量は「今いくら持っているか」で
 * あって期間の量ではないので、期間で絞ると `/contents` の件数と食い違う。
 * 成長曲線の `total` / `totalBytes` は蔵書の最初からの累積のままにしてある
 * （切り出した範囲だけで数え直すと、折れ線が途中から 0 になって「消えた」ように見える）。
 *
 * 合計は全体値のまま返す（容量と件数だけではタイトルが漏れないため）。視聴制限が効くのは
 * `/stats/health` の巻抜けと `/stats/rankings` の一覧。
 */
export function createStatsLibraryRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/stats/library',
    asyncHandler(async (req, res) => {
      const query = parseStatsQuery(req);
      const [snapshot, { dayOptions }] = await Promise.all([
        loadLibrarySnapshot(db, query),
        loadStatsOptions(dataDir)
      ]);
      const result = aggregateLibrarySnapshot(snapshot, query.accessScope, dayOptions);

      res.json({
        scope: query.scope,
        from: query.from.toISOString(),
        to: query.to.toISOString(),
        contentTypes: result.contentTypes,
        totals: result.totals,
        variantBytes: result.variantBytes,
        // 粒度は月固定。日別の蔵書増加は点が疎すぎて折れ線にならない
        growth: clipGrowth(result.growth, query.from, query.to, dayOptions),
        acquisition: snapshot.acquisition
      });
    })
  );

  return router;
}

/** 月キーは境界設定で切られているので、比較する側も必ず同じ変換を通す */
function clipGrowth(
  points: LibraryGrowthPoint[],
  from: Date,
  to: Date,
  opt: StatDayOptions
): LibraryGrowthPoint[] {
  const fromMonth = toStatMonth(from.getTime(), opt);
  const toMonth = toStatMonth(to.getTime(), opt);
  return points.filter((p) => p.month >= fromMonth && p.month <= toMonth);
}
