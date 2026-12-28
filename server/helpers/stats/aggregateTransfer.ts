/**
 * 通信量（TransferHourly）の集計。
 *
 * 記録側は「UTC 毎正時 × ユーザー × カテゴリ × 方向」の 1 行に積んである
 * （`server/middleware/transferMeter.ts`）。ここではそれを時間軸へ畳み直す。
 *
 * `aggregateSessions.ts` と同じ約束で書く:
 *   - 期間の絞り込みと軸のキー生成は SQL（`strftime`）側でやり、返る行を軸の
 *     カーディナリティ × カテゴリ × 方向に抑える
 *   - `$queryRaw` の日時は **`Date` をそのまま渡す**（TEXT の書式へアダプタが揃えるため。
 *     epoch ミリ秒や `Z` 付き文字列を渡すと範囲比較が黙って外れる）
 *   - `SUM(bytes)` は **bigint** で返る。`res.json` は BigInt を直列化できず 500 になるので、
 *     DB から読んだ直後に number へ落とす
 *
 * 軸の書式表は `aggregateSessions.ts` の AXIS_SPEC と同じものを持つ（あちらは非公開で、
 * 集計対象のテーブルも違う）。**片方だけ直すと日別と通信量で日境界がずれる**ので、
 * 変えるときは必ず両方を揃えること。
 */
import { Prisma } from '../prismaClient';
import type { PrismaClient } from '../prismaClient';
import type { StatDayOptions } from './dayBoundary';
import { TRANSFER_CATEGORIES } from './transferCategory';

export type TransferAxis = 'day' | 'month' | 'year' | 'weekday' | 'hour' | 'weekdayHour';

export interface TransferUsage {
  bytesDown: number;
  bytesUp: number;
  requests: number;
}

export interface TransferBucket extends TransferUsage {
  key: string;
}

export interface TransferCategoryStat extends TransferUsage {
  category: string;
}

export interface TransferAggregate {
  buckets: TransferBucket[];
  categories: TransferCategoryStat[];
  totals: TransferUsage;
}

export interface TransferPeriod {
  from: Date;
  to: Date;
  /** null なら全ユーザー（scope=all）。システム由来の行（userId='-'）も含む */
  userId: string | null;
}

/** 集計キー（日 / 月 / 年）にだけ日境界のシフトを掛ける。曜日・時間帯は実時計のまま */
const AXIS_SPEC: Record<TransferAxis, { format: string; boundary: boolean }> = {
  day: { format: '%Y-%m-%d', boundary: true },
  month: { format: '%Y-%m', boundary: true },
  year: { format: '%Y', boundary: true },
  weekday: { format: '%w', boundary: false },
  hour: { format: '%H', boundary: false },
  weekdayHour: { format: '%w-%H', boundary: false }
};

type RawNumber = number | bigint | string | null;

function num(value: RawNumber): number {
  return value === null ? 0 : Number(value);
}

function shiftModifier(opt: StatDayOptions, withBoundary: boolean): string {
  const minutes = opt.tzOffsetMinutes - (withBoundary ? opt.boundaryHour * 60 : 0);
  const seconds = minutes * 60;
  return `${seconds < 0 ? '' : '+'}${seconds} seconds`;
}

function emptyUsage(): TransferUsage {
  return { bytesDown: 0, bytesUp: 0, requests: 0 };
}

function addUsage(target: TransferUsage, row: RawRow): void {
  const bytes = num(row.bytes);
  if (row.direction === 'up') target.bytesUp += bytes;
  else target.bytesDown += bytes;
  target.requests += num(row.requests);
}

interface RawRow {
  bucketKey: string;
  category: string;
  direction: string;
  bytes: RawNumber;
  requests: RawNumber;
}

/**
 * 時間軸・カテゴリ別・合計を 1 クエリで。返る行は
 * 軸のカーディナリティ × カテゴリ（8）× 方向（2）で頭打ちになる。
 */
export async function aggregateTransfer(
  db: PrismaClient,
  period: TransferPeriod,
  axis: TransferAxis,
  dayOptions: StatDayOptions
): Promise<TransferAggregate> {
  const spec = AXIS_SPEC[axis];
  const range = Prisma.sql`hour_start >= ${period.from} AND hour_start <= ${period.to}`;
  const where =
    period.userId === null ? range : Prisma.sql`${range} AND user_id = ${period.userId}`;
  const rows = await db.$queryRaw<RawRow[]>(Prisma.sql`
    SELECT strftime(${spec.format}, hour_start, ${shiftModifier(dayOptions, spec.boundary)}) AS bucketKey,
           category, direction, SUM(bytes) AS bytes, SUM(requests) AS requests
      FROM transfer_hourly
     WHERE ${where}
     GROUP BY bucketKey, category, direction`);

  const byKey = new Map<string, TransferBucket>();
  const byCategory = new Map<string, TransferCategoryStat>();
  const totals = emptyUsage();

  for (const row of rows) {
    let bucket = byKey.get(row.bucketKey);
    if (!bucket) {
      bucket = { key: row.bucketKey, ...emptyUsage() };
      byKey.set(row.bucketKey, bucket);
    }
    let category = byCategory.get(row.category);
    if (!category) {
      category = { category: row.category, ...emptyUsage() };
      byCategory.set(row.category, category);
    }
    addUsage(bucket, row);
    addUsage(category, row);
    addUsage(totals, row);
  }

  // 観測されなかったカテゴリも 0 で並べる（期間を変えるたびに凡例の項目が増減しないように）
  for (const id of TRANSFER_CATEGORIES) {
    if (!byCategory.has(id)) byCategory.set(id, { category: id, ...emptyUsage() });
  }

  return {
    buckets: [...byKey.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)),
    categories: [...byCategory.values()].sort(
      (a, b) =>
        b.bytesDown + b.bytesUp - (a.bytesDown + a.bytesUp) || (a.category < b.category ? -1 : 1)
    ),
    totals
  };
}
