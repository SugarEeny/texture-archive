import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { CarryoverCandidate } from '../../../services/api/carryoverApi';
import { CarryoverCandidateCard, type CarryoverCardItem } from './CarryoverCandidateCard';

interface Props {
  items: CarryoverCardItem[];
  onPick: (candidate: CarryoverCandidate) => void;
  onDismiss: () => void;
}

/**
 * タイトル欄の下に出す引き継ぎ候補の一覧。候補ゼロなら見出しごと描かない
 * （入力のたびに空の箱が現れるとフォームが縦に揺れる）。
 */
export function CarryoverCandidateList({ items, onPick, onDismiss }: Props) {
  if (items.length === 0) return null;

  return (
    <div className='space-y-2 rounded-lg bg-muted p-2.5'>
      <div className='flex items-center justify-between gap-2'>
        <h3 className='text-xs font-medium text-muted-foreground'>似ている作品が見つかりました</h3>
        <Button
          type='button'
          variant='ghost'
          size='icon-xs'
          aria-label='引き継ぎ候補を閉じる'
          onClick={onDismiss}
        >
          <X />
        </Button>
      </div>
      <ul className='space-y-1.5'>
        {items.map((item) => (
          <li key={item.candidate.contentId}>
            <CarryoverCandidateCard item={item} onPick={onPick} />
          </li>
        ))}
      </ul>
    </div>
  );
}
