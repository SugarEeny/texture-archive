import { ChevronRight } from 'lucide-react';
import type { ContentDetail } from '../../types/ui';
import { SquareThumb } from '../common/SquareThumb';
import { buildVariantCards } from './variantCardMeta';

interface Props {
  content: ContentDetail;
  selectedId: number;
  /** バリアントタブを開く。ここでは選び直さず、選ぶ場所へ案内するだけ */
  onOpenVariants: () => void;
}

/**
 * 左レールの「表示中のバリアント」（リファレンス DetailB）。
 *
 * **ここでは選び直さない。** 以前は shadcn の Select を置いていたが、選択肢が
 * 名前の文字列だけになり、サムネもファイル数も見ずに選ぶことになっていた。
 * 今どれを見ているかだけを出し、選ぶのは絵の並んだバリアントタブに任せる。
 *
 * バリアントを持たない作品（71作品中69件）ではブロックごと出さない。
 */
export function DetailVariantSelect({ content, selectedId, onOpenVariants }: Props) {
  if (content.childVariants.length === 0) return null;

  const cards = buildVariantCards(content);
  const current = cards.find((c) => c.id === selectedId) ?? cards[0];

  return (
    <div>
      <div className='mb-1.5 flex items-baseline justify-between gap-2'>
        <span className='text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'>
          表示中のバリアント
        </span>
        <span className='text-[11px] font-medium text-muted-foreground tabular-nums'>
          {cards.length}件
        </span>
      </div>
      <button
        type='button'
        onClick={onOpenVariants}
        aria-label={`バリアントを選ぶ（表示中: ${current.title}）`}
        className='flex w-full items-center gap-2.5 rounded-lg bg-primary-soft p-2 text-left transition-colors hover:bg-primary/15'
      >
        <div className='w-9 shrink-0'>
          <SquareThumb
            src={current.thumbnailUrl}
            alt={current.title}
            contentTypeId={current.contentTypeId}
            iconSize={16}
          />
        </div>
        <div className='min-w-0 grow'>
          <p className='truncate text-xs font-semibold text-primary'>{current.title}</p>
          {current.subtitle && (
            <p className='truncate text-[11px] font-medium text-muted-foreground'>
              {current.subtitle}
            </p>
          )}
        </div>
        <ChevronRight className='size-4 shrink-0 text-primary' />
      </button>
    </div>
  );
}
