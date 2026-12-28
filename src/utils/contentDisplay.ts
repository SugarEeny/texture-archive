import type { Content, ContentDetail } from '../types/ui';
import { formatPriceWithCurrency } from './formatPrice';

export function getAuthorLabel(c: Content): string {
  if (c.platformType === 'social_media') return c.socialMediaAuthorName;
  if (c.platformType === 'subscription') return c.subscriptionAuthorName;
  if (c.platformType === 'purchase' && c.purchaseAuthorName) return c.purchaseAuthorName;
  return c.publisherName;
}

export function getPriceLabel(c: Content): string {
  if (c.platformType === 'subscription' && c.subscriptionTier) return c.subscriptionTier;
  return formatPriceWithCurrency(c.price, c.currency) ?? '';
}

/**
 * 編集画面を持つプラットフォームかどうか。作品の編集ボタンも記事の追加・編集導線もこれに揃える。
 *
 * `.includes` で書かないのは、**platform が増えても型エラーが出ず黙って false に倒れる**ため
 * （導線が理由もなく消える）。`switch` + `never` なら網羅漏れがコンパイル時に落ちる。
 */
export function canEditContent(platformType: ContentDetail['platformType']): boolean {
  switch (platformType) {
    case 'purchase':
    case 'subscription':
    case 'social_media':
      return true;
    case 'other':
      return false;
    default: {
      const exhaustive: never = platformType;
      return exhaustive;
    }
  }
}
