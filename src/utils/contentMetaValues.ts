import { formatPriceWithCurrency } from './formatPrice';
import { formatDateISO } from './dateUtils';

interface ContentMetaInput {
  price?: number | string | null;
  currency?: string;
  subscriptionTier?: string;
  score: number | null;
  addedAt?: string | null;
  /** ゴミ箱のみ。入っていれば追加日でなく削除日を出す */
  deletedAt?: string | null;
}

export interface ContentMetaValues {
  priceText: string | null;
  score: number | null;
  date: { kind: 'deleted' | 'added'; text: string } | null;
}

/** 作品メタ（価格・評価・日付）の表示値。subscriptionTier が価格より優先、deletedAt が addedAt より優先 */
export function getContentMetaValues({
  price,
  currency,
  subscriptionTier,
  score,
  addedAt,
  deletedAt
}: ContentMetaInput): ContentMetaValues {
  const priceText = subscriptionTier ?? formatPriceWithCurrency(price, currency);
  const deletedAtText = formatDateISO(deletedAt);
  const addedAtText = formatDateISO(addedAt);
  const date = deletedAtText
    ? { kind: 'deleted' as const, text: deletedAtText }
    : addedAtText
      ? { kind: 'added' as const, text: addedAtText }
      : null;
  return { priceText, score, date };
}
