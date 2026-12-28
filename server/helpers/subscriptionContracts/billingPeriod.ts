/**
 * 定額支援の請求の区切り（`Platform.billingPeriod`）。決済を契約の期間に畳むとき、期間の終わり（最後の日）の決め方を選ぶ。
 *
 * - `rolling`: 支払日から 1 か月（開始日を起点に、決済の件数ぶん先の日の前日まで）
 * - `monthEnd`: 月末締め（最後の決済の月の月末まで）
 *
 * サービスによって方式が違うので、後から方式（締め日の指定など）を足せるように列挙で持つ。
 * フロントからも import するので、ここには他のモジュールを import しない。
 */
export const BILLING_PERIODS = ['rolling', 'monthEnd'] as const;

export type BillingPeriod = (typeof BILLING_PERIODS)[number];

export function isBillingPeriod(value: unknown): value is BillingPeriod {
  return typeof value === 'string' && (BILLING_PERIODS as readonly string[]).includes(value);
}
