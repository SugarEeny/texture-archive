import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AppliedFilterChip } from '../../../utils/contentsFilter/appliedFilterChips';

type ChipView = Pick<AppliedFilterChip, 'key' | 'label' | 'tone' | 'removeLabel'>;

interface Props<T extends ChipView> {
  chips: readonly T[];
  /** 見出しの「N 項目」。絞り込みの種類の数（タブの件数と同じ）を呼び出し側から渡す */
  count: number;
  onRemove: (chip: T) => void;
}

const TONE_CLASS: Record<AppliedFilterChip['tone'], string> = {
  default: 'bg-primary-soft text-primary',
  exclude: 'bg-destructive/10 text-destructive',
  missing: 'bg-muted text-muted-foreground'
};

// ✕ のホバーは「押すと外れる」予告（§6.1）。除外チップは地が既に destructive/10 なので 1 段濃くする
const REMOVE_HOVER_CLASS: Record<AppliedFilterChip['tone'], string> = {
  default: 'hover:bg-destructive/10 hover:text-destructive',
  exclude: 'hover:bg-destructive/20',
  missing: 'hover:bg-destructive/10 hover:text-destructive'
};

// SP は右端 24px をフェードさせて「まだある」を示す。末尾のスペーサー（w-6）で最後のチップを逃がす
const SP_ROW =
  'max-sm:max-h-none max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:no-scrollbar max-sm:[mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]';

function Chip<T extends ChipView>({ chip, onRemove }: { chip: T; onRemove: (chip: T) => void }) {
  return (
    <span
      data-tone={chip.tone}
      className={cn(
        'inline-flex h-6 max-w-full shrink-0 items-center gap-0.5 rounded-full pr-0.5 pl-2.5 text-[11px] leading-[14px] font-medium whitespace-nowrap max-sm:h-7',
        TONE_CLASS[chip.tone]
      )}
    >
      <span className='truncate'>{chip.label}</span>
      <button
        type='button'
        aria-label={chip.removeLabel}
        className={cn(
          'inline-flex size-5 shrink-0 items-center justify-center rounded-full max-sm:size-6',
          REMOVE_HOVER_CLASS[chip.tone]
        )}
        onClick={() => onRemove(chip)}
      >
        <X className='size-3.5' />
      </button>
    </span>
  );
}

/**
 * 絞り込みドロワーの上に固定する「適用中」列（作品一覧とマスタ一覧で共用）。0 件なら何も描かない。
 * PC は見出し + 折り返し（約 3 行で列の中だけ縦スクロール）、SP は見出しを隠して 1 行の横スクロール。
 */
export function AppliedFilterChips<T extends ChipView>({ chips, count, onRemove }: Props<T>) {
  if (chips.length === 0) return null;
  return (
    <div className='shrink-0 border-b border-border px-4 pt-2 pb-3 max-sm:pb-2'>
      <p className='mb-2 flex items-center justify-between text-xs leading-4 font-medium text-foreground max-sm:hidden'>
        適用中
        <span className='font-normal text-muted-foreground'>{count} 項目</span>
      </p>
      <div className={cn('flex max-h-20 flex-wrap gap-1 overflow-y-auto', SP_ROW)}>
        {chips.map((chip) => (
          <Chip key={chip.key} chip={chip} onRemove={onRemove} />
        ))}
        <span aria-hidden='true' className='hidden w-6 shrink-0 max-sm:block' />
      </div>
    </div>
  );
}
