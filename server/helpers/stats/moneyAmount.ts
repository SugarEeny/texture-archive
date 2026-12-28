/**
 * 金銭系の集計における**金額の解決規則**。`PriceRecord` の価格もサブスク契約の課金額も
 * ここを通す（どちらも「1回の支払い」であって、通貨の扱いが違う理由が無い）。
 *
 * 集計本体（`aggregateMoney.ts`）から切り出してあるのは、金額の解決が**下位の語彙**だから。
 * 集計本体に置いたままだと、契約側（`subscriptionBilling.ts`）が集計本体を import することに
 * なり、集計本体が契約側を使いたくなった瞬間に循環する。規則を写経して回避するのは論外で
 * （片方だけ通貨規則が変わると支出の合計とランキングが静かに食い違う）、下位へ出すのが正しい。
 *
 * ## 金額の型（Decimal）
 * `PriceRecord.price` / `baseAmount` は Prisma では `Decimal` 型で、実行時は decimal.js の
 * インスタンスとして返る（dev.db で実測。`typeof === 'object'` / `constructor.name === 'Decimal2'`）。
 * **これを直接足してはいけない** — `valueOf()` が文字列を返すため `0 + decimal` が `"01000"` という
 * 文字列に化け、BigInt と違って例外にもならず静かに壊れる。
 * そこで `TransferHourly.bytes` の BigInt と同じ方針を採り、**bigint / Decimal を集計層より奥に
 * 入れない**。集計側の入力型は `number | null` に固定し、変換は呼び出し側（`findMany` の直後）の
 * 責務とする。変換には {@link toAmount} を使うこと。
 *
 * ## 通貨
 * `currency` / `baseCurrency` があり通貨は混在し得る。`baseAmount`（記録時点の基準通貨換算額）を
 * 最優先し、無い場合は**同一通貨のときだけ** `price` で代用する（既存データの大半は JPY で
 * `baseAmount` が null）。異通貨で換算額が無い行はレートを持たないので**除外**する。
 * 金額が確定しない行を 0 として足すと平均単価・割引率が壊れるため、**件数からも落とす**。
 */

/** decimal.js インスタンスの構造的な型。`@prisma/client` に依存しないための最小定義 */
export interface DecimalLike {
  toNumber: () => number;
}

/**
 * Prisma の `Decimal` / 文字列 / 数値を集計用の `number` へ正規化する。
 * 数値にならない値・未入力は **null**（0 に倒すと平均が壊れる）。
 */
export function toAmount(value: number | string | DecimalLike | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'object' ? value.toNumber() : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** 金額の解決に必要な部分だけ（{@link resolveRecordAmount} 用の narrow） */
export interface MoneyAmountFields {
  price: number | null;
  currency: string;
  /** 記録時点の基準通貨換算額 */
  baseAmount: number | null;
  baseCurrency: string;
}

/**
 * 1レコードの金額を基準通貨で解決する。換算できない行は null（0 にしない）。
 */
export function resolveRecordAmount(row: MoneyAmountFields): number | null {
  if (row.baseAmount !== null) return row.baseAmount;
  if (row.price === null) return null;
  // 換算額が無い場合、レートを持たないので異通貨は諦める（同一通貨なら price がそのまま基準額）
  return row.currency === row.baseCurrency ? row.price : null;
}
