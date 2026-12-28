import { Check, Repeat2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ContentDetail } from '../../types/ui';
import { DetailGridCard, DetailCardGrid } from './DetailGridCard';
import { buildVariantCards, type VariantCard } from './variantCardMeta';

interface Props {
  content: ContentDetail;
  /** 表示中のバリアント（本体なら content.id） */
  selectedId: number;
  onSelectVariant: (id: number) => void;
  /** 渡すと、バリアントのカードに「本体にする」を出す（編集できる管理者だけ） */
  onPromote?: (id: number) => void;
}

function CardFooter({ card, onPromote }: { card: VariantCard; onPromote?: (id: number) => void }) {
  if (card.isMain) {
    return (
      <span className='inline-flex h-5 w-fit items-center rounded-sm bg-primary-soft px-1.5 text-[11px] font-semibold text-primary'>
        本体
      </span>
    );
  }
  if (!onPromote) return null;
  return (
    <Button
      type='button'
      variant='outline'
      size='sm'
      className='h-7 w-fit gap-1 px-2 text-xs'
      aria-label={`${card.title} を本体にする`}
      onClick={() => onPromote(card.id)}
    >
      <Repeat2 className='size-3.5' />
      本体にする
    </Button>
  );
}

/**
 * バリアントタブ（リファレンス DetailB の「サブコンテンツ」）。
 *
 * **本体もカードの1枚として並べる。** 別扱いにすると「今どれを見ているか」が
 * 並びの外に置かれて分かりにくい。選択中は箱の枠と右上のチェックで示す。
 *
 * B は見出しに絞り込み欄を持つが、実データでバリアントを持つのは71作品中2件・
 * それぞれ 2件と 1件しかない。**数件のために絞り込みは置かない**。
 *
 * 本体のカードには「本体」タグ、バリアントのカードには「本体にする」を、カードの button の外の
 * 下の行に置く（押してもカードの選択は動かない）。
 */
export function DetailVariantTab({ content, selectedId, onSelectVariant, onPromote }: Props) {
  const cards = buildVariantCards(content);

  return (
    <DetailCardGrid>
      {cards.map((card) => {
        const selected = card.id === selectedId;
        return (
          <DetailGridCard
            key={card.id}
            src={card.thumbnailUrl}
            alt={card.title}
            contentTypeId={card.contentTypeId}
            title={card.title}
            subtitle={card.subtitle}
            selected={selected}
            topRight={
              selected ? (
                <span
                  data-testid='variant-selected'
                  className='flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground'
                >
                  <Check className='size-3' strokeWidth={3} />
                </span>
              ) : undefined
            }
            footer={<CardFooter card={card} onPromote={onPromote} />}
            onClick={() => onSelectVariant(card.id)}
            ariaLabel={selected ? `${card.title}（表示中）` : `${card.title} に切り替える`}
          />
        );
      })}
    </DetailCardGrid>
  );
}
