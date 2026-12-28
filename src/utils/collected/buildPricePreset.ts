// 採録（定価）と採録の購入（支払額）から、購入情報セクションへ流し込む preset を組む。純関数。
//
// **通貨の欄はセクションに1つしかない。** 実際に支払った額の通貨を採り、食い違う定価は
// 載せない（片方が別通貨のまま表示されると、どちらの金額も嘘になる）。

import { isPurchaseCurrency, type PricePreset } from '../pricePreset';
import { formatPurchaseDay, purchaseFormValueOf } from '../releaseDateTime';

export interface BuildPricePresetInput {
  /** 同じ値を続けて流しても「新しい取り込み」として写させる鍵 */
  key: number;
  /** 取り込みダイアログで選ばれた定価（商品ページの表示価格） */
  listPrice?: { price: number; currency: string };
  /** 人が取り込みダイアログで選んだ買った事実。選んでいなければ省略 */
  purchase?: { price: number; currency: string; purchasedAt: string };
}

/** 流し込むものが何も無ければ null（欄に触らない） */
export function buildPricePreset({
  key,
  listPrice,
  purchase
}: BuildPricePresetInput): PricePreset | null {
  const paid =
    purchase && isPurchaseCurrency(purchase.currency)
      ? {
          currency: purchase.currency,
          paidPrice: String(purchase.price),
          // 欄の形（端末の TZ）。秒・ミリ秒まで持つ（落とすと記録される購入日から消える）。
          // 日付だけの購入日（時刻不明）は日付だけを入れ、時刻を作らない
          acquiredAt: purchaseFormValueOf(purchase.purchasedAt),
          fromPurchase: { purchasedAtLabel: formatPurchaseDay(purchase.purchasedAt) }
        }
      : null;

  const list =
    listPrice &&
    isPurchaseCurrency(listPrice.currency) &&
    (paid === null || paid.currency === listPrice.currency)
      ? { currency: listPrice.currency, listPrice: String(listPrice.price) }
      : null;

  if (!paid && !list) return null;
  return {
    key,
    currency: paid?.currency ?? list!.currency,
    ...(list ? { listPrice: list.listPrice } : {}),
    ...(paid
      ? {
          paidPrice: paid.paidPrice,
          acquiredAt: paid.acquiredAt,
          fromPurchase: paid.fromPurchase
        }
      : {})
  };
}
