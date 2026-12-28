import { Repeat, Share2, ShoppingBag, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ContentKind } from '../../../server/routes/contents/kindChangeTypes';
import { KIND_LABEL, KIND_ORDER } from '../../utils/contentKindChange';

const ICON: Record<ContentKind, LucideIcon> = {
  purchase: ShoppingBag,
  subscription: Repeat,
  social_media: Share2
};

interface Props {
  /** 選んだ変える先。開いたときは null（未選択） */
  value: ContentKind | null;
  /** 今の種類。選べない（薄く出す） */
  current: ContentKind | null;
  onChange: (kind: ContentKind) => void;
}

/** 「変える先」の 3 択。今の種類は選べない */
export function KindSegment({ value, current, onChange }: Props) {
  return (
    <div
      role='radiogroup'
      aria-label='変える先の種類'
      className='grid grid-cols-3 gap-1 rounded-xl border border-border p-1'
    >
      {KIND_ORDER.map((kind) => {
        const Icon = ICON[kind];
        const isCurrent = kind === current;
        const on = kind === value;
        return (
          <button
            key={kind}
            type='button'
            role='radio'
            aria-checked={on}
            aria-disabled={isCurrent || undefined}
            onClick={() => !isCurrent && onChange(kind)}
            className={cn(
              'flex h-9 items-center justify-center gap-2 rounded-lg text-sm',
              on ? 'bg-primary-soft font-semibold text-primary' : 'font-medium',
              isCurrent ? 'opacity-45' : !on && 'hover:bg-accent'
            )}
          >
            <Icon size={16} aria-hidden />
            {KIND_LABEL[kind]}
          </button>
        );
      })}
    </div>
  );
}
