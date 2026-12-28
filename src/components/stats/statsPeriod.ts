/**
 * 期間セレクタの選択肢と、そこから統計 API の `from` / `to` を作る純粋関数。
 *
 * 統計 API はどれも `from` / `to` を受けるので、期間はページで 1 つだけ持って
 * 全グラフに配る（PeriodSelector は id だけを扱い、範囲の算出はここに閉じる）。
 *
 * 境界は **現在時刻からのローリング**にする。「日の変わり目」は StatsSettings の
 * dayBoundaryHour / tzOffsetMinutes というサーバー全体の設定なので、フロント側で
 * 再現するとサーバーの集計とずれる。ここでは素直に「直近 N 時間ぶん」と解釈する。
 */
export type StatsPeriodId = '24h' | '7d' | '30d' | '1y' | 'all';

export interface StatsPeriodOption {
  id: StatsPeriodId;
  label: string;
}

/** 統計 API に渡す期間。全期間はどちらも持たない（= サーバー既定の全件） */
export interface StatsRange {
  from?: string;
  to?: string;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const SPAN_MS: Record<Exclude<StatsPeriodId, 'all'>, number> = {
  '24h': DAY_MS,
  '7d': 7 * DAY_MS,
  '30d': 30 * DAY_MS,
  '1y': 365 * DAY_MS
};

export const STATS_PERIODS: readonly StatsPeriodOption[] = [
  { id: '24h', label: '24時間' },
  { id: '7d', label: '7日' },
  { id: '30d', label: '30日' },
  { id: '1y', label: '1年' },
  { id: 'all', label: '全期間' }
];

export function resolvePeriodRange(id: StatsPeriodId, now: number = Date.now()): StatsRange {
  if (id === 'all') return {};
  return {
    from: new Date(now - SPAN_MS[id]).toISOString(),
    to: new Date(now).toISOString()
  };
}
