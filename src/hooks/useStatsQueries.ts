/**
 * 責務: 統計 API 7 本の取得フック（`useStatsResource` の薄い包み）。
 * 利用元: 統計ページ
 * 依存: api.getStats* / useStatsResource
 * 注意: **期間はページ側で 1 つだけ解決して全フックに配る**（`resolvePeriodRange()`）。
 *       ここで現在時刻を作ると、グラフごとに範囲が食い違ううえサーバーのキャッシュも
 *       毎回別キーになる。受け取った from / to はそのまま渡し、undefined なら
 *       API クライアントがクエリから落とす（= サーバー既定の「全期間」）。
 */
import { useCallback } from 'react';
import { api } from '../services/api';
import type { StatsListParams, StatsQueryParams, StatsRankingParams } from '../services/api';
import { useStatsResource } from './useStatsResource';

export function useStatsActivity(params: StatsQueryParams = {}) {
  const { scope, from, to, granularity } = params;
  const fetcher = useCallback(
    () => api.getStatsActivity({ scope, from, to, granularity }),
    [scope, from, to, granularity]
  );
  return useStatsResource(fetcher, '閲覧統計の取得に失敗しました');
}

export function useStatsTransfer(params: StatsQueryParams = {}) {
  const { scope, from, to, granularity } = params;
  const fetcher = useCallback(
    () => api.getStatsTransfer({ scope, from, to, granularity }),
    [scope, from, to, granularity]
  );
  return useStatsResource(fetcher, '通信量の取得に失敗しました');
}

export function useStatsLibrary(params: StatsQueryParams = {}) {
  const { scope, from, to } = params;
  // granularity は蔵書側で使わない（成長曲線は月固定）
  const fetcher = useCallback(() => api.getStatsLibrary({ scope, from, to }), [scope, from, to]);
  return useStatsResource(fetcher, '蔵書統計の取得に失敗しました');
}

export function useStatsHealth(params: StatsQueryParams = {}) {
  const { scope } = params;
  // 健全性は「今の蔵書」の話なので期間を渡さない（渡してもサーバーは無視する）
  const fetcher = useCallback(() => api.getStatsHealth({ scope }), [scope]);
  return useStatsResource(fetcher, '蔵書の健全性の取得に失敗しました');
}

/** metric が price / cost-per-hour のときは非 admin で forbidden が立つ */
export function useStatsRankings(params: StatsRankingParams = {}) {
  const { scope, from, to, metric, limit } = params;
  const fetcher = useCallback(
    () => api.getStatsRankings({ scope, from, to, metric, limit }),
    [scope, from, to, metric, limit]
  );
  return useStatsResource(fetcher, 'ランキングの取得に失敗しました');
}

export function useStatsTags(params: StatsListParams = {}) {
  const { scope, from, to, limit } = params;
  const fetcher = useCallback(
    () => api.getStatsTags({ scope, from, to, limit }),
    [scope, from, to, limit]
  );
  return useStatsResource(fetcher, 'タグ統計の取得に失敗しました');
}

/** **admin 限定**。非 admin では error ではなく forbidden が立つ */
export function useStatsMoney(params: StatsListParams = {}) {
  const { scope, from, to, limit } = params;
  const fetcher = useCallback(
    () => api.getStatsMoney({ scope, from, to, limit }),
    [scope, from, to, limit]
  );
  return useStatsResource(fetcher, '支出統計の取得に失敗しました');
}
