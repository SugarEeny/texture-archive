import type { Request } from 'express';
import { z } from 'zod';
import { HttpError } from '../../helpers/HttpError';
import { requireScope } from '../../middleware/accessScope';
import type { AccessScope } from '../../helpers/contentScope';
import { readAppSettings, type StatsSettings } from '../../helpers/appSettings';
import type { StatDayOptions } from '../../helpers/stats/dayBoundary';
import type { SessionAxis, SessionAggregateOptions } from '../../helpers/stats/aggregateSessions';

/**
 * 統計の読み取り系エンドポイントに共通するクエリの解析。
 *
 * 7 本のエンドポイントが同じ `scope` / `from` / `to` / `granularity` を受けるので、
 * 解釈をここ 1 箇所に閉じ込める（片方だけ既定値が違うと、同じ画面のグラフ同士で
 * 期間が食い違う）。
 */

export type StatsScope = 'me' | 'all';

/** 時間軸の粒度。集計側の {@link SessionAxis} と同じ語彙を使う */
export const STATS_GRANULARITIES = [
  'day',
  'month',
  'year',
  'weekday',
  'hour',
  'weekdayHour'
] as const;

export type StatsGranularity = (typeof STATS_GRANULARITIES)[number];

/**
 * 期間の既定。**「全期間」を意味する固定値**にするのが要点で、`to` を `Date.now()` に
 * すると同じ「全期間」の要求が毎回別のキャッシュキーになり、キャッシュが一切効かなくなる。
 * フロントの期間セレクタも「全期間」では from/to を送らない（`src/components/stats/statsPeriod.ts`）。
 */
export const STATS_PERIOD_START = new Date('1970-01-01T00:00:00.000Z');
export const STATS_PERIOD_END = new Date('9999-12-31T00:00:00.000Z');

const MAX_LIMIT = 200;

const querySchema = z.object({
  scope: z.enum(['me', 'all']).default('me'),
  from: z.string().optional(),
  to: z.string().optional(),
  granularity: z.enum(STATS_GRANULARITIES).default('day'),
  force: z.string().optional()
});

export interface StatsQuery {
  scope: StatsScope;
  /** 集計対象ユーザー。scope=all は null（集計側の `SessionPeriod.userId` と同じ約束） */
  userId: string | null;
  from: Date;
  to: Date;
  granularity: StatsGranularity;
  /** 視聴制限。**一覧を絞るときだけ**使う（合計は全体値） */
  accessScope: AccessScope;
  /**
   * キャッシュキーの共通部分。scope=me では userId が入る。
   * 視聴制限はここに含めない（キャッシュには絞り込み前の集計だけを載せる約束のため）
   */
  /** 粒度に依存しない集計用のキャッシュキー（granularity を含まない） */
  baseKeyParts: (string | number | null)[];
  keyParts: (string | number | null)[];
  force: boolean;
}

export function parseStatsQuery(req: Request): StatsQuery {
  const parsed = querySchema.safeParse(req.query ?? {});
  if (!parsed.success) {
    throw new HttpError(400, 'Invalid stats query', { issues: parsed.error.issues });
  }
  const { scope, granularity } = parsed.data;
  const accessScope = requireScope(req);
  const from = parseDate(parsed.data.from, 'from') ?? STATS_PERIOD_START;
  const to = parseDate(parsed.data.to, 'to') ?? STATS_PERIOD_END;
  if (from.getTime() > to.getTime()) {
    throw new HttpError(400, 'from は to より前である必要があります');
  }
  const userId = scope === 'all' ? null : accessScope.userId;

  return {
    scope,
    userId,
    from,
    to,
    granularity,
    accessScope,
    // 粒度に依存しない集計（作品軸・タイトル突合）を granularity 別に持つと、
    // 統計ページを開くたび同じ groupBy が粒度の数だけ走る。キーを2系統に分ける
    baseKeyParts: [scope, userId, from.toISOString(), to.toISOString()],
    keyParts: [scope, userId, from.toISOString(), to.toISOString(), granularity],
    force: parsed.data.force === '1'
  };
}

function parseDate(value: string | undefined, field: string): Date | null {
  if (value === undefined || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `${field} が日時として読めません`);
  return date;
}

/** 一覧の件数上限。無指定は既定値、上限を超えたら頭打ちにする */
export function parseLimit(value: unknown, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1) {
    throw new HttpError(400, 'limit は 1 以上の整数で指定してください');
  }
  return Math.min(n, MAX_LIMIT);
}

/** 設定値（`AppSettings.stats`）を集計側の日境界オプションへ移す */
export function toDayOptions(stats: {
  dayBoundaryHour: number;
  tzOffsetMinutes: number;
}): StatDayOptions {
  return { tzOffsetMinutes: stats.tzOffsetMinutes, boundaryHour: stats.dayBoundaryHour };
}

/**
 * 統計設定（`AppSettings.stats`）をそのまま読む。
 *
 * 閲覧セッションの集計に要らない値（放置サブスクの判定日数など）はここから取る。
 * {@link loadStatsOptions} は日境界と読了閾値だけの narrow な形なので、
 * 用途の違う値を混ぜず**別関数のまま**にしている。
 */
export async function loadStatsSettings(dataDir: string): Promise<StatsSettings> {
  const { stats } = await readAppSettings(dataDir);
  return stats;
}

/**
 * 集計の「意味」を決める設定を読む。日境界・TZ・読了閾値は
 * **必ずここから取る**（既定値をルート側に書くと設定変更が一部のグラフにだけ効く）。
 */
export async function loadStatsOptions(dataDir: string): Promise<SessionAggregateOptions> {
  const stats = await loadStatsSettings(dataDir);
  return { dayOptions: toDayOptions(stats), readThresholds: stats.readThresholdIndex };
}

/** granularity は集計側の軸語彙と 1 対 1 なのでそのまま渡す */
export function toSessionAxis(granularity: StatsGranularity): SessionAxis {
  return granularity;
}
