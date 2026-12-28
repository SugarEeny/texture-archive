import { Trash2, RotateCcw, File as FileIcon } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';
import type { ExistingEditSlot } from '../../hooks/useEditFileSlots';

interface Props {
  existingSlots: ExistingEditSlot[];
  onMarkForDeletion: (contentId: number) => void;
  onRestoreVariant: (contentId: number) => void;
}

function SlotRow({
  slot,
  onMark,
  onRestore
}: {
  slot: ExistingEditSlot;
  onMark: (id: number) => void;
  onRestore: (id: number) => void;
}) {
  const isVariant = slot.kind === 'existing-variant';
  return (
    <div className='flex items-center gap-3 px-4 py-2.5 border-b border-border last:border-b-0'>
      <FileIcon size={16} className='shrink-0 text-muted-foreground' />
      <div className='flex-1 min-w-0'>
        <span
          className={cn(
            'text-sm font-medium truncate block',
            slot.markedForDeletion && 'text-warning line-through'
          )}
        >
          {slot.label ?? '(ラベルなし)'}
        </span>
        {slot.files.length > 0 && (
          <span className='text-xs text-muted-foreground'>{slot.files.length}ファイル</span>
        )}
      </div>
      {isVariant && !slot.markedForDeletion && (
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='text-muted-foreground hover:text-destructive shrink-0'
          onClick={() => onMark(slot.contentId!)}
          aria-label='削除'
        >
          <Trash2 size={14} />
          <span className='sr-only'>削除</span>
        </Button>
      )}
      {isVariant && slot.markedForDeletion && (
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='text-warning hover:text-warning/80 shrink-0'
          onClick={() => onRestore(slot.contentId!)}
          aria-label='復元'
        >
          <RotateCcw size={14} />
          <span className='sr-only'>復元</span>
        </Button>
      )}
    </div>
  );
}

export function EditFileSlotPanel({ existingSlots, onMarkForDeletion, onRestoreVariant }: Props) {
  return (
    <div className='border border-border rounded-xl overflow-hidden bg-card'>
      {existingSlots.map((slot) => (
        <SlotRow
          key={slot.id}
          slot={slot}
          onMark={onMarkForDeletion}
          onRestore={onRestoreVariant}
        />
      ))}
    </div>
  );
}
