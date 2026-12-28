/**
 * 金額まわりの表示。
 *
 * `utils/formatPrice.ts` の `formatPriceWithCurrency` は **0 と null を「未設定」として
 * null に落とす**（作品カードの価格欄の都合）。統計では「0 円だった」も「¥0」と出す必要が
 * あるので、そちらは使わずここで完結させる。通貨は統計 API が円建ての合計しか返さないため
 * 円固定でよい。
 */
import { formatCount, formatPercentValue } from '../statsFormat';

/** `¥12,345`。負値（値上がりで買った分）は `-¥1,200` と符号を前に出す */
export function formatYen(amount: number): string {
  if (!Number.isFinite(amount)) return '¥0';
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}¥${formatCount(Math.abs(rounded))}`;
}

/**
 * 円per時間。**単価を出せないときはダッシュ**にする —
 * 視聴 0 の作品で 0 除算の結果をそのまま `¥0/時` と出すと「安く済んだ」に読めてしまう。
 */
export function formatYenPerHour(yenPerHour: number): string {
  if (!Number.isFinite(yenPerHour) || yenPerHour < 0) return '—';
  return `${formatYen(yenPerHour)}/時`;
}

/** サーバーが返す 0〜1 の**加重平均**をそのまま百分率にする（自前で平均を取り直さない） */
export function formatDiscountRate(rate: number): string {
  if (!Number.isFinite(rate)) return '0.0%';
  return formatPercentValue(rate * 100, 1);
}

const MONTH_KEY = /^(\d{4})-(\d{2})$/;

/** `2026-08` → `26/08`。軸ラベルは 12 個並ぶので年を 2 桁に詰める */
export function formatMonthAxis(month: string): string {
  const matched = MONTH_KEY.exec(month);
  if (!matched) return month;
  return `${matched[1].slice(2)}/${matched[2]}`;
}

/** `2026-08` → `2026年8月`。ツールチップは 1 個しか出ないので省略しない */
export function formatMonthLabel(month: string): string {
  const matched = MONTH_KEY.exec(month);
  if (!matched) return month;
  return `${matched[1]}年${Number(matched[2])}月`;
}

const YEAR_KEY = /^\d{4}$/;

/**
 * `2026` → `2026`。**意図的に素通し**で、月軸のように 2 桁へは詰めない —
 * 年の目盛りは本数が桁違いに少なくて 4 桁でも並びきるうえ、`26` とだけ出すと
 * 月軸の `26/08` と読み違える。
 *
 * 恒等でも関数として置くのは、`MoneySpendingChart` が軸の切り替えを
 * 「どちらの整形関数を渡すか」だけで済ませられるようにするため（呼び出し側に分岐を作らない）。
 */
export function formatYearAxis(year: string): string {
  return year;
}

/** `2026` → `2026年`。ツールチップ用。年キーとして読めない値は年を足さずそのまま返す */
export function formatYearLabel(year: string): string {
  return YEAR_KEY.test(year) ? `${year}年` : year;
}

/**
 * `¥2,980/月`。**継続中サブスクの固定費**を表す単位で、円/時間と違い割り算をしない。
 * したがって 0 は「求められなかった」ではなく「本当に 0 円」なので `¥0/月` と出す
 * （ダッシュにするのは負値や NaN のように金額として成立しない入力だけ）。
 */
export function formatMonthlyRate(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return '—';
  return `${formatYen(amount)}/月`;
}
