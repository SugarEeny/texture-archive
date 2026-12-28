/**
 * seed 用の日時ヘルパー。基準日を引数で受け、`Math.random` / `Date.now` を使わず決定的に作る。
 * 日付は日本時間（+09:00）の暦で数える（拡張が送る形に合わせる）。
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const pad = (n: number): string => String(n).padStart(2, '0');

/** 基準日の `daysAgo` 日前の日本時間の暦日 `YYYY-MM-DD` */
export function jstDay(base: Date, daysAgo: number): string {
  return new Date(base.getTime() - daysAgo * DAY_MS + JST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 基準日の `daysAgo` 日前の `hour:minute`（日本時間）を、オフセット付きの ISO 8601 で */
export function jstIso(base: Date, daysAgo: number, hour = 12, minute = 0): string {
  return `${jstDay(base, daysAgo)}T${pad(hour)}:${pad(minute)}:00+09:00`;
}

/** 基準日の月から `monthsAgo` か月前の `day` 日（日本時間、1〜28）の `hour:minute` */
export function jstMonthIso(
  base: Date,
  monthsAgo: number,
  day: number,
  hour = 12,
  minute = 0
): string {
  const jst = new Date(base.getTime() + JST_OFFSET_MS);
  const idx = jst.getUTCFullYear() * 12 + jst.getUTCMonth() - monthsAgo;
  const year = Math.floor(idx / 12);
  return `${year}-${pad((idx % 12) + 1)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00+09:00`;
}
