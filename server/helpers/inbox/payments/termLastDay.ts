/**
 * 期間の最後に有効な日（含む）を、プラットフォームの請求の区切り（`BillingPeriod`）で決める純粋関数。
 * 日付は `YYYY-MM-DD` の文字列と整数だけで扱う（`server/helpers/inbox/payments/**` は日付メソッド禁止）。
 *
 * - `rolling`: 開始日の日をアンカーに、`months` か月先の日の前日（展開の規則と同じ）
 * - `monthEnd`: 最後の決済の月の月末（始まりは最初の決済日のまま。月末の日数は開始日に依らない）
 */
import { addMonthsClamped, daysInMonth } from '../../stats/subscriptionBilling';
import { dayBefore } from '../../subscriptionContracts/contractPeriod';
import type { BillingPeriod } from '../../subscriptionContracts/billingPeriod';

export interface TermBasis {
  /** 期間の開始日 */
  startDay: string;
  /** 最後の決済日 */
  lastPaidDay: string;
  /** 開始日から数えた期間の月数（rolling で使う） */
  months: number;
}

export function termLastDay(method: BillingPeriod, { startDay, lastPaidDay, months }: TermBasis) {
  if (method === 'monthEnd') {
    const year = Number(lastPaidDay.slice(0, 4));
    const month = Number(lastPaidDay.slice(5, 7));
    return `${lastPaidDay.slice(0, 8)}${String(daysInMonth(year, month)).padStart(2, '0')}`;
  }
  return dayBefore(
    addMonthsClamped(
      Number(startDay.slice(8, 10)),
      Number(startDay.slice(0, 4)),
      Number(startDay.slice(5, 7)),
      months
    )
  );
}
