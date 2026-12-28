import { HardDriveDownload, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { StarRating } from '@/components/ui/star-rating';
import { getContentMetaValues } from '@/utils/contentMetaValues';

interface Props {
  platformName?: string;
  price?: number | string | null;
  currency?: string;
  subscriptionTier?: string;
  score: number | null;
  addedAt?: string | null;
  /** ゴミ箱のみ。入っていれば下端を追加日でなく削除日にする（「いつ消したか」が判断材料） */
  deletedAt?: string | null;
  /** root へ合流させるクラス */
  className?: string;
}

export function ContentMetaSidebar({
  platformName,
  price,
  currency,
  subscriptionTier,
  score,
  addedAt,
  deletedAt,
  className
}: Props) {
  const {
    priceText,
    score: scoreValue,
    date
  } = getContentMetaValues({ price, currency, subscriptionTier, score, addedAt, deletedAt });

  return (
    <div className={cn('flex flex-col items-end min-w-0 shrink-0 min-h-16', className)}>
      {/* 上端: プラットフォーム */}
      {platformName && (
        <p
          data-testid='platform-name'
          className='text-[11px] font-bold tracking-[0.08em] uppercase text-muted-foreground truncate max-w-full'
        >
          {platformName}
        </p>
      )}

      {/* 中央: 価格・評価（my-auto で上下の空きを均等分割して縦中央に配置） */}
      <div data-testid='center-group' className='my-auto flex flex-col items-end gap-0.5'>
        {priceText && (
          <p data-testid='price' className='text-sm font-semibold truncate max-w-full'>
            {priceText}
          </p>
        )}
        <div data-testid='score-area' className='h-5.5 flex items-center'>
          {scoreValue !== null && <StarRating rating={scoreValue} readOnly size={13} />}
        </div>
      </div>

      {/* 下端: 削除日（ゴミ箱）または追加日 */}
      {date && (
        <div
          data-testid={date.kind === 'deleted' ? 'deleted-at' : 'added-at'}
          className='flex items-center gap-0.5 text-[11px] font-medium text-muted-foreground'
        >
          {date.kind === 'deleted' ? (
            <Trash2 size={11} className='shrink-0' />
          ) : (
            <HardDriveDownload size={11} className='shrink-0' />
          )}
          <span>{date.text}</span>
        </div>
      )}
    </div>
  );
}
