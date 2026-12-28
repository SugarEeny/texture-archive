import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { isAdminRequest } from '../../helpers/requestUser';
import { buildSessionRanking } from '../../helpers/stats/aggregateSessions';
import { loadSessionContentStats } from '../../helpers/stats/loadSessionStats';
import { loadLibrarySnapshot } from '../../helpers/stats/loadLibraryStats';
import {
  aggregateMoneySnapshot,
  loadMoneySnapshot,
  paidTotalsByRoot
} from '../../helpers/stats/loadMoneyStats';
import {
  rankByCostPerHour,
  rankByLibrary,
  rankByPrice,
  rankBySession,
  type RankingResult
} from '../../helpers/stats/rankingEntries';
import { loadStatsOptions, parseLimit, parseStatsQuery, type StatsQuery } from './params';

/**
 * 作品ランキング。指標が違っても同じ形の行を返す（`rankingEntries.ts`）。
 *
 * **金額系（price / cost-per-hour）は admin 限定**。`/stats/money` を admin に閉じても、
 * ここから取得価格が読めては意味が無い。403 の判定はパスではなく指標に対して行う。
 *
 * 視聴制限は「タイトルを出す一覧」であるここで必ず効く。制限作品は件数にも残さず落とし、
 * 削除済み作品はタイトルを伏せて `hidden` へ合算する。
 */

const METRICS = ['time', 'count', 'bytes', 'size', 'price', 'cost-per-hour'] as const;

export type RankingMetric = (typeof METRICS)[number];

/** 金額を露出する指標。/stats/money と同じ admin 限定を課す */
const MONEY_METRICS: readonly RankingMetric[] = ['price', 'cost-per-hour'];

const DEFAULT_LIMIT = 20;

export function createStatsRankingsRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/stats/rankings',
    asyncHandler(async (req, res) => {
      const query = parseStatsQuery(req);
      const metric = parseMetric(req.query.metric);
      if (MONEY_METRICS.includes(metric) && !isAdminRequest(req)) {
        throw new HttpError(403, '金額の統計には管理者権限が必要です');
      }
      const limit = parseLimit(req.query.limit, DEFAULT_LIMIT);
      const result = await buildRanking(db, dataDir, query, metric);

      res.json({
        scope: query.scope,
        metric,
        order: result.order,
        from: query.from.toISOString(),
        to: query.to.toISOString(),
        entries: result.entries.slice(0, limit),
        hidden: result.hidden
      });
    })
  );

  return router;
}

function parseMetric(value: unknown): RankingMetric {
  if (value === undefined || value === '') return 'time';
  if (typeof value === 'string' && (METRICS as readonly string[]).includes(value)) {
    return value as RankingMetric;
  }
  throw new HttpError(400, `metric は ${METRICS.join(' | ')} のいずれかで指定してください`);
}

async function buildRanking(
  db: PrismaClient,
  dataDir: string,
  query: StatsQuery,
  metric: RankingMetric
): Promise<RankingResult> {
  if (metric === 'time' || metric === 'count') {
    const options = await loadStatsOptions(dataDir);
    // ランキングに要るのは作品軸だけ。時間軸まで含む loadSessionSnapshot を呼ぶと、
    // 粒度別キャッシュに引きずられて使わない集計が走る
    const snapshot = await loadSessionContentStats(db, query, options);
    // 視聴制限はここで初めて掛かる（キャッシュに載っているのは絞り込み前の値）
    const ranking = buildSessionRanking(snapshot.contentStats, {
      contents: snapshot.contents,
      scope: query.accessScope
    });
    return rankBySession(ranking, metric);
  }

  if (metric === 'bytes' || metric === 'size') {
    return rankByLibrary(await loadLibrarySnapshot(db, query), query.accessScope, metric);
  }

  const [money, library, { dayOptions }] = await Promise.all([
    loadMoneySnapshot(db, query),
    // 種別だけを蔵書側から借りる（金銭の集計は contentTypeId を持たない）
    loadLibrarySnapshot(db, query),
    loadStatsOptions(dataDir)
  ]);
  const contentTypeById = new Map(library.rows.map((row) => [row.id, row.contentTypeId]));
  if (metric === 'price') {
    return rankByPrice(money, query.accessScope, paidTotalsByRoot(money), contentTypeById);
  }
  const result = aggregateMoneySnapshot(money, query.accessScope, dayOptions);
  return rankByCostPerHour(result.costPerHour, contentTypeById);
}
