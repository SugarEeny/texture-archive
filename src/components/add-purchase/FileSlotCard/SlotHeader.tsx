import { Folder, FolderOpen, X } from 'lucide-react';
import type { FileSlot } from '../../../utils/fileUtils';
import { MAIN_FALLBACK_LABEL, variantFallbackLabel } from '../../../utils/variantDisplay';

interface Props {
  slot: FileSlot;
  /**
   * fileSlots 上の位置。main は常に先頭（useFileSlots が初期値で置き、削除もできない）なので
   * これがそのままバリアント番号になる。同じ画面のタブと同じ数え方。
   */
  index: number;
  onRemoveSlot: (slotId: string) => void;
}

export function SlotHeader({ slot, index, onRemoveSlot }: Props) {
  return (
    <div className='flex items-center gap-2 px-3 py-2 border-b border-border'>
      {slot.type === 'main' ? (
        <Folder className='w-4 h-4 text-muted-foreground shrink-0' />
      ) : (
        <FolderOpen className='w-4 h-4 text-muted-foreground shrink-0' />
      )}
      <div className='flex-1 min-w-0'>
        {/* 名前を付けていれば main スロットでもそれを出す（同じ画面のタブと揃える）。
            無ければ自動採番のラベル。「差分」はここだけの5つ目の呼び名だった */}
        <span className='text-sm font-medium text-foreground'>
          {slot.label || (slot.type === 'main' ? MAIN_FALLBACK_LABEL : variantFallbackLabel(index))}
        </span>
      </div>
      {slot.type === 'variant' && (
        <button
          type='button'
          className='text-muted-foreground hover:text-destructive transition-colors ml-1 shrink-0'
          onClick={(e) => {
            e.stopPropagation();
            onRemoveSlot(slot.id);
          }}
          title='スロットを削除'
        >
          <X className='w-3.5 h-3.5' />
        </button>
      )}
    </div>
  );
}
