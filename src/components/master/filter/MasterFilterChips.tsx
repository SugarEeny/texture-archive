import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FilterChip } from '@/utils/masterFilter/masterFilterLabels';

interface MasterFilterChipsProps {
  chips: FilterChip[];
  /** exclude は除外のチップのとき true（同じ条件の含む側は残す） */
  onClear: (key: string, exclude?: boolean) => void;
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
          key={chip.exclude ? `${chip.key}-exclude` : chip.key}
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded-full py-0 pr-1.5 pl-2.5 text-xs font-medium',
            chip.exclude ? 'bg-destructive/10 text-destructive' : 'bg-primary-soft text-primary'
          )}
        >
          {chip.label}
          <button
            type='button'
            onClick={() => onClear(chip.key, chip.exclude)}
            aria-label={`「${chip.label}」を外す`}
            className='flex'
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
