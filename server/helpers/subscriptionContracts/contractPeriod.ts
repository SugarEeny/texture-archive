/**
 * 定額支援の契約の期間（`SubscriptionContract` の `startedAt` / `endedAt`）を扱う純粋関数。
 *
 * **期間は閉区間 [startedAt, endedAt]**: 終了日は「最後に有効な日」で、その日も契約に含む
 * （null は継続中）。DB・API・画面のどこでも同じ意味で持つ。比べ方・前後の日をここに寄せて、
 * 半開区間（終了日 = 対象外になる最初の日）と取り違えないようにする。
 *
 * 日付は `YYYY-MM-DD` の文字列と整数だけで扱う（プロセス TZ に依存しない。`Date` を使わない）。
 * フロントからも import するので、ここには他のモジュールを import しない。
 */

export interface ContractPeriod {
  startedAt: string;
  /** 最後に有効な日（含む）。null = 継続中 */
  endedAt: string | null;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function parts(day: string): [number, number, number] {
  return [Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10))];
}

function format(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 前日 */
export function dayBefore(day: string): string {
  const [y, m, d] = parts(day);
  if (d > 1) return format(y, m, d - 1);
  if (m > 1) return format(y, m - 1, daysInMonth(y, m - 1));
  return format(y - 1, 12, 31);
}

/** 翌日 */
export function dayAfter(day: string): string {
  const [y, m, d] = parts(day);
  if (d < daysInMonth(y, m)) return format(y, m, d + 1);
  if (m < 12) return format(y, m + 1, 1);
  return format(y + 1, 1, 1);
}

/** その日が期間に含まれるか（開始日・終了日とも含む） */
export function periodIncludes(period: ContractPeriod, day: string): boolean {
  return period.startedAt <= day && (period.endedAt === null || day <= period.endedAt);
}

/** 2 つの期間が 1 日でも重なるか。同じ日に終わって始まる期間は、その日が両方に含まれるので重なる */
export function periodsOverlap(a: ContractPeriod, b: ContractPeriod): boolean {
  return (
    (b.endedAt === null || a.startedAt <= b.endedAt) &&
    (a.endedAt === null || b.startedAt <= a.endedAt)
  );
}

/** 終了日が開始日以降か（開始日と同じ日は 1 日の契約として有効） */
export function isValidPeriod(startedAt: string, endedAt: string | null): boolean {
  return endedAt === null || endedAt >= startedAt;
}
