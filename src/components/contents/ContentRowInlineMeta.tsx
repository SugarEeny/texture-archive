import { HardDriveDownload, Trash2 } from 'lucide-react';
import { StarRating } from '@/components/ui/star-rating';
import { Content } from '../../types/ui';
import { getContentMetaValues } from '../../utils/contentMetaValues';

interface Props {
  product: Content;
  /** ゴミ箱では追加日でなく削除日を出す */
  isTrash?: boolean;
}

function getRowMetaValues(product: Content, isTrash?: boolean) {
  const subscriptionTier =
    product.platformType === 'subscription' ? product.subscriptionTier : undefined;
  return getContentMetaValues({
    price: product.price,
    currency: product.currency,
    subscriptionTier,
    score: product.rating,
    addedAt: product.createdAt,
    deletedAt: isTrash ? product.deletedAt : null
  });
}

/**
 * 狭い幅のリスト行の「評価・価格」の横 1 行。PC では ContentMetaSidebar が担うので隠す。
 * 値が無いものは要素ごと出さないが、容れ物は h-5 で残す（等高のため）。
 * 日付はここに並べない — 375px では星と日付で幅が尽き、価格が 1 文字に潰れる。サムネの下の
 * ContentRowNarrowDate が持つ。
 */
export function ContentRowInlineMeta({ product, isTrash }: Props) {
  const { priceText, score } = getRowMetaValues(product, isTrash);

  return (
    <div
      data-testid='row-inline-meta'
      className='hidden @max-[560px]:flex h-5 items-center gap-3 min-w-0'
    >
      {score !== null && (
        <span data-testid='inline-score' className='flex shrink-0 items-center'>
          <StarRating rating={score} readOnly size={13} />
        </span>
      )}
      {priceText && (
        <span data-testid='inline-price' className='min-w-0 truncate text-sm font-semibold'>
          {priceText}
        </span>
      )}
    </div>
  );
}

/**
 * 狭い幅のリスト行で、サムネの下に置く日付（ゴミ箱は削除日）。PC では ContentMetaSidebar が担うので隠す。
 * 高さは leading-3.5（14px）に固定 — サムネ 108 + gap 6 + 14 = 行の内側 128px で等高（152px）を保つ
 */
export function ContentRowNarrowDate({ product, isTrash }: Props) {
  const { date } = getRowMetaValues(product, isTrash);
  if (!date) return null;

  return (
    <span
      data-testid={date.kind === 'deleted' ? 'inline-deleted-at' : 'inline-added-at'}
      className='hidden @max-[560px]:flex items-center justify-center gap-0.5 text-[11px] leading-3.5 font-medium text-muted-foreground'
    >
      {date.kind === 'deleted' ? (
        <Trash2 size={11} className='shrink-0' />
      ) : (
        <HardDriveDownload size={11} className='shrink-0' />
      )}
      <span>{date.text}</span>
    </span>
  );
}
