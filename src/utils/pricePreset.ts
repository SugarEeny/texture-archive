// 購入情報セクション（PurchaseInfoSection）の通貨と、採録から金額を流し込む preset の形。
// セクションは金額をローカル state に持つので、外から入れるには「一度だけ写す」鍵が要る。

export const PURCHASE_CURRENCIES = ['JPY', 'USD'] as const;
export type PurchaseCurrency = (typeof PURCHASE_CURRENCIES)[number];

export function isPurchaseCurrency(value: string): value is PurchaseCurrency {
  return (PURCHASE_CURRENCIES as readonly string[]).includes(value);
}

/** 購入価格の出所。採録の購入履歴から流し込んだときだけ付く（欄の下の案内に出す） */
export interface PurchaseOrigin {
  /** 欄に添える購入日の表示（例 '2026/01/01'） */
  purchasedAtLabel: string;
}

/** key が変わったときだけセクションが値を写す。同じ key の再レンダーでは人が打ち直した値を守る */
export interface PricePreset {
  key: number;
  currency: PurchaseCurrency;
  /** 定価（採録の商品ページ由来）。undefined なら欄を触らない */
  listPrice?: string;
  /** 購入価格（採録の購入履歴由来）。undefined なら欄を触らない */
  paidPrice?: string;
  /** 購入日。入力欄の形（'YYYY-MM-DD HH:mm'）で渡す */
  acquiredAt?: string;
  /** paidPrice の出所。あるときだけ欄の下に案内を出す */
  fromPurchase?: PurchaseOrigin;
}
