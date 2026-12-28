/**
 * 金銭系の「時間軸の系列」を組み立てる純粋関数。月キーの連番化・穴埋め・年次への畳み込みを持つ。
 *
 * `aggregateMoney.ts` から切り出したのは、支出の系列が **購入（PriceRecord）とサブスク契約の
 * 課金イベントの2系列**になり、組み立てが集計本体（金額の解決・作品への畳み込み）と別の
 * 関心事になったため。ここは「月キーの配列をどう並べるか」だけを知っていればよい。
 *
 * ## 月キーは文字列と整数だけで扱う
 * `YYYY-MM` / `YYYY-MM-DD` は辞書順がそのまま時系列順なので、比較も並べ替えも文字列で足りる。
 * TZ 依存の `Date` メソッド（`getMonth` 等）は使わない（`dayBoundary.ts` 冒頭の理由と同じで、
 * 本番 Docker は UTC・開発機は JST なので同じデータが 1 ヶ月ずれる）。
 *
 * ## 日境界の非対称について
 * 購入は `toStatMonth`（既定 JST 04:00 境界）で月バケットに入るが、サブスクの課金日は
 * **カレンダー日**として境界 0 で月バケットに入る（`subscriptionBilling.ts` 参照）。
 * そのため両者がずれるのは「毎月 1 日の 00:00〜04:00 に購入した記録」だけで、その 1 件は
 * 購入としては前月、サブスクの月キーとしては当月に入る。課金日という**カレンダー上の事実**に
 * 閲覧セッション用の日境界を当てる理屈が無いため、意図的にこの非対称を許容している。
 */

/**
 * 支出推移の穴埋め上限（月数 = 100年）。取得日の打ち間違い（西暦 9999 等）1件で
 * 数万要素の配列を返さないための保険。超えたら観測された月だけを返す。
 */
export const MAX_FILLED_MONTHS = 1200;

/** 購入のみを畳んだ月次アキュムレータの値 */
export interface MonthlyBucket {
  amount: number;
  /** 金額が確定したレコード件数（未入力・換算不能は含まない） */
  count: number;
}

/** 購入のみの月次 1 点。既存 `/stats/money` の `monthly` の形 */
export interface MonthlySpending extends MonthlyBucket {
  /** `YYYY-MM` */
  month: string;
}

/**
 * 購入とサブスクの 2 系列を持つ金額の内訳。
 *
 * `count` が購入だけを数えるのは既存レスポンスの意味（「何作品買ったか」）を保つため。
 * 課金イベントは作品ではないので {@link SpendingBreakdown.subscriptionCount} に分けて持つ。
 */
export interface SpendingBreakdown {
  /** 購入 + サブスクの合計。**この節の主役の値** */
  amount: number;
  /** 購入 PriceRecord の件数。サブスクは含まない */
  count: number;
  purchaseAmount: number;
  subscriptionAmount: number;
  /** 課金イベント件数 */
  subscriptionCount: number;
}

/** 2 系列の月次 1 点 */
export interface MonthlySpendingPoint extends SpendingBreakdown {
  /** `YYYY-MM` */
  month: string;
}

/** 2 系列の年次 1 点 */
export interface YearlySpendingPoint extends SpendingBreakdown {
  /** `YYYY` */
  year: string;
}

/** 支出の出どころ。金額と件数のどちらへ足すかがこれで決まる */
export type SpendingKind = 'purchase' | 'subscription';

/** `YYYY-MM` ↔ 連番。TZ 依存の Date メソッドを避けるため文字列と整数だけで計算する */
export function monthIndex(month: string): number {
  return Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1);
}

export function monthKey(index: number): string {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

/** 購入のみの月次アキュムレータへ 1 件足す */
export function addMonth(acc: Map<string, MonthlyBucket>, month: string, amount: number): void {
  const cur = acc.get(month) ?? { amount: 0, count: 0 };
  cur.amount += amount;
  cur.count++;
  acc.set(month, cur);
}

export function emptySpending(): SpendingBreakdown {
  return { amount: 0, count: 0, purchaseAmount: 0, subscriptionAmount: 0, subscriptionCount: 0 };
}

/**
 * 2 系列の月次アキュムレータへ 1 件足す。
 *
 * 合計 `amount` を足す場所を **1 箇所に閉じ込める**のが目的。呼び出し側で内訳と合計を
 * 別々に足すと、片方の系列だけ合計への加算を忘れても誰も気付かない（グラフの棒の高さと
 * タイルの総額が静かに食い違う）。
 */
export function addSpending(
  acc: Map<string, SpendingBreakdown>,
  month: string,
  kind: SpendingKind,
  amount: number
): void {
  const cur = acc.get(month) ?? emptySpending();
  cur.amount += amount;
  if (kind === 'purchase') {
    cur.purchaseAmount += amount;
    cur.count++;
  } else {
    cur.subscriptionAmount += amount;
    cur.subscriptionCount++;
  }
  acc.set(month, cur);
}

/**
 * 観測された最初と最後の月の間を埋めた月キー列。
 *
 * 支出の無い月を落とすと折れ線が隣の月と直結して「その月も買った」ように見えるため埋める。
 * ただし間隔が {@link MAX_FILLED_MONTHS} を超えたら諦めて観測された月だけを返す。
 */
function filledMonthKeys(observed: string[]): string[] {
  if (observed.length === 0) return [];
  const first = monthIndex(observed[0]);
  const last = monthIndex(observed[observed.length - 1]);
  if (last - first + 1 > MAX_FILLED_MONTHS) return observed;

  const out: string[] = [];
  for (let i = first; i <= last; i++) out.push(monthKey(i));
  return out;
}

export function buildMonthly(acc: Map<string, MonthlyBucket>): MonthlySpending[] {
  return filledMonthKeys([...acc.keys()].sort()).map((month) => ({
    month,
    ...(acc.get(month) ?? { amount: 0, count: 0 })
  }));
}

export function buildMonthlySpending(acc: Map<string, SpendingBreakdown>): MonthlySpendingPoint[] {
  return filledMonthKeys([...acc.keys()].sort()).map((month) => ({
    month,
    ...(acc.get(month) ?? emptySpending())
  }));
}

/**
 * 月次を年へ畳む。
 *
 * `toStatYear(x) === toStatMonth(x).slice(0, 4)` が恒等（`dayBoundary.ts` は同じ境界シフト後の
 * ISO 文字列を切っているだけ）なので、年次は月次の畳み込みで**厳密に**求まる。年を生データから
 * 集計し直すと同じ判断が 2 箇所に増え、片方だけ通貨規則や境界が変わったときに静かに食い違う。
 *
 * 年の穴埋めはしない。入力の月次が既に穴埋め済みなので年が飛ぶことは無く、月次側が
 * {@link MAX_FILLED_MONTHS} で穴埋めを諦めた場合は年次にも同じ穴が残るのが一貫している。
 */
export function buildYearly(monthly: MonthlySpendingPoint[]): YearlySpendingPoint[] {
  const acc = new Map<string, SpendingBreakdown>();
  for (const point of monthly) {
    const year = point.month.slice(0, 4);
    const cur = acc.get(year) ?? emptySpending();
    cur.amount += point.amount;
    cur.count += point.count;
    cur.purchaseAmount += point.purchaseAmount;
    cur.subscriptionAmount += point.subscriptionAmount;
    cur.subscriptionCount += point.subscriptionCount;
    acc.set(year, cur);
  }
  return [...acc.keys()].sort().map((year) => ({ year, ...(acc.get(year) ?? emptySpending()) }));
}
