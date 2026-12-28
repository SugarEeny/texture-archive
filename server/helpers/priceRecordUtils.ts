const VALID_PRICE_TYPES = ['paid', 'list'] as const;
export type PriceType = (typeof VALID_PRICE_TYPES)[number];

export function isValidPriceType(value: string): value is PriceType {
  return (VALID_PRICE_TYPES as readonly string[]).includes(value);
}

// ISO 4217: 大文字アルファベット3文字
export function isValidCurrencyCode(value: string): boolean {
  return /^[A-Z]{3}$/.test(value);
}

type PriceRecordInput = {
  contentId: number;
  priceType: string;
  price: number | null;
  currency: string;
  baseAmount?: number | null;
  note?: string | null;
  acquiredAt?: Date;
  acquiredTimeKnown?: boolean;
  expiresAt?: Date | null;
  subscriptionPlanId?: number | null;
};

type PriceRecordData = {
  contentId: number;
  priceType: string;
  price: number | null;
  currency: string;
  baseAmount: number | null;
  baseCurrency: string;
  note?: string | null;
  acquiredAt?: Date;
  acquiredTimeKnown?: boolean;
  expiresAt?: Date | null;
  subscriptionPlanId?: number | null;
};

/**
 * 記録時点の基準通貨（JPY）換算額を決める。手動入力を最優先し、未入力なら **JPY のときだけ**
 * 額面をコピーする。非 JPY はレートを推測せず null のままにして、統計側の
 * `resolveRecordAmount()` に「金額不明」として弾かせる（推測値で合計を汚さないため）。
 *
 * PriceRecord とサブスク契約（`server/routes/subscriptionContractsDto.ts`）で
 * 規則が二重化しないよう、両者はここを通す。
 */
export function resolveBaseAmount(
  amount: number | null,
  currency: string,
  baseAmount?: number | null
): number | null {
  if (baseAmount != null) return baseAmount;
  if (amount == null || currency !== 'JPY') return null;
  return amount;
}

// 手動入力の baseAmount を優先。未入力の場合は JPY なら price を自動セット、それ以外は null
export function buildPriceRecordData(input: PriceRecordInput): PriceRecordData {
  return {
    ...input,
    baseAmount: resolveBaseAmount(input.price, input.currency, input.baseAmount),
    baseCurrency: 'JPY'
  };
}
