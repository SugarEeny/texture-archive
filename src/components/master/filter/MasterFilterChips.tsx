import { X } from 'lucide-react';
import type { FilterChip } from '@/utils/masterFilter/masterFilterLabels';

interface MasterFilterChipsProps {
  chips: FilterChip[];
  onClear: (key: string) => void;
  onClearAll: () => void;
}

/**
 * 適用中の条件チップ行（ヘッダー下）。1件以上あるときだけ描画する。
 * 折り返し可能な flex-wrap で、SP 幅でも横スクロールを出さない。
 */
export function MasterFilterChips({ chips, onClear, onClearAll }: MasterFilterChipsProps) {
  if (chips.length === 0) return null;

  return (
    <div className='flex flex-wrap items-center gap-2'>
      {chips.map((chip) => (
        <span
          key={chip.key}
          className='inline-flex h-7 items-center gap-1.5 rounded-full bg-primary-soft py-0 pr-1.5 pl-2.5 text-xs font-medium text-primary'
        >
          {chip.label}
          <button
            type='button'
            onClick={() => onClear(chip.key)}
            aria-label={`「${chip.label}」を外す`}
            className='flex text-primary'
          >
            <X className='size-3' />
          </button>
        </span>
      ))}
      <button
        type='button'
        onClick={onClearAll}
        className='text-xs text-muted-foreground hover:text-foreground'
      >
        すべてクリア
      </button>
    </div>
  );
}
