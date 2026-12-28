export type DatePreset =
  'thisMonth' | 'lastMonth' | 'thisYear' | 'lastYear' | 'last7d' | 'last30d' | 'last90d' | 'last1y';

export const DATE_PRESETS: readonly { value: DatePreset; label: string }[] = [
  { value: 'thisMonth', label: '今月' },
  { value: 'lastMonth', label: '先月' },
  { value: 'thisYear', label: '今年' },
  { value: 'lastYear', label: '昨年' },
  { value: 'last7d', label: '直近 7 日' },
  { value: 'last30d', label: '直近 30 日' },
  { value: 'last90d', label: '直近 90 日' },
  { value: 'last1y', label: '直近 1 年' }
];

const PRESET_VALUES: ReadonlySet<string> = new Set(DATE_PRESETS.map((p) => p.value));

/** URL などの未知の文字列がプリセットかどうか */
export function isDatePreset(v: string | null | undefined): v is DatePreset {
  return typeof v === 'string' && PRESET_VALUES.has(v);
}

export interface YmdParts {
  year: number;
  month: number;
  day: number;
}

/** 端末ローカルの今日の年月日（month は 1〜12） */
export function todayParts(now: Date): YmdParts {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function lastDayOf(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const fmt = (d: YmdParts) => `${pad(d.year, 4)}-${pad(d.month)}-${pad(d.day)}`;

function addDays(d: YmdParts, n: number): YmdParts {
  let { year, month, day } = d;
  for (let i = 0; i < Math.abs(n); i++) {
    if (n > 0) {
      day++;
      if (day > lastDayOf(year, month)) {
        day = 1;
        month++;
        if (month > 12) {
          month = 1;
          year++;
        }
      }
    } else {
      day--;
      if (day < 1) {
        month--;
        if (month < 1) {
          month = 12;
          year--;
        }
        day = lastDayOf(year, month);
      }
    }
  }
  return { year, month, day };
}

/** 今日を含む n 日間（YYYY-MM-DD の両端含む）。作品一覧の「直近 n 日」と新着バッジが共用する */
export function lastNDaysRange(today: YmdParts, n: number): { from: string; to: string } {
  return { from: fmt(addDays(today, -(n - 1))), to: fmt(today) };
}

/**
 * プリセットの期間（YYYY-MM-DD の両端含む）。整数計算のみで Date は使わない
 * （UTC / ローカルのずれを生まない）
 */
export function datePresetRange(preset: DatePreset, today: YmdParts): { from: string; to: string } {
  const { year, month } = today;
  switch (preset) {
    case 'thisMonth':
      return {
        from: fmt({ year, month, day: 1 }),
        to: fmt({ year, month, day: lastDayOf(year, month) })
      };
    case 'lastMonth': {
      const y = month === 1 ? year - 1 : year;
      const m = month === 1 ? 12 : month - 1;
      return {
        from: fmt({ year: y, month: m, day: 1 }),
        to: fmt({ year: y, month: m, day: lastDayOf(y, m) })
      };
    }
    case 'thisYear':
      return { from: `${pad(year, 4)}-01-01`, to: `${pad(year, 4)}-12-31` };
    case 'lastYear':
      return { from: `${pad(year - 1, 4)}-01-01`, to: `${pad(year - 1, 4)}-12-31` };
    case 'last7d':
      return lastNDaysRange(today, 7);
    case 'last30d':
      return lastNDaysRange(today, 30);
    case 'last90d':
      return lastNDaysRange(today, 90);
    case 'last1y': {
      // 1 年前の同日の翌日から。前年に同日が無い（2/29）ときは前年 2 月末日を同日とみなす
      const day = Math.min(today.day, lastDayOf(year - 1, month));
      return { from: fmt(addDays({ year: year - 1, month, day }, 1)), to: fmt(today) };
    }
  }
}
