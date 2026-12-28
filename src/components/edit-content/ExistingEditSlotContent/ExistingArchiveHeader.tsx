import { useMemo } from 'react';
import { ChevronDown, RotateCcw, X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { SwipeActionRow } from '../../common/SwipeActionRow';
import { buildFileRowSwipeActions } from '../../add-purchase/FileSlotTabContent/fileRowSwipeActions';
import { useHoverNone } from '../../../hooks/useHoverNone';

interface Props {
  fileName: string;
  entryCount: number;
  isDeleted: boolean;
  isCollapsed: boolean;
  onDelete: () => void;
  onRestore: () => void;
  onToggle: () => void;
}

export function ExistingArchiveHeader({
  fileName,
  entryCount,
  isDeleted,
  isCollapsed,
  onDelete,
  onRestore,
  onToggle
}: Props) {
  const hoverNone = useHoverNone();
  const actions = useMemo(
    () => (isDeleted ? [] : buildFileRowSwipeActions({ name: fileName, onDelete })),
    [isDeleted, fileName, onDelete]
  );
  return (
    <SwipeActionRow
      actions={actions}
      stripClassName='-my-2 -mr-3 ml-3'
      data-testid='existing-archive-header'
      className='group/row flex items-center gap-2 px-3 py-2 hover:bg-accent transition-colors cursor-pointer'
      onClick={onToggle}
    >
      {!isDeleted && (
        <ChevronDown
          className={cn(
            'w-3.5 h-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
            isCollapsed && '-rotate-90'
          )}
        />
      )}
      <span
        className={cn(
          'flex-1 min-w-0 text-xs font-medium truncate',
          isDeleted && 'line-through opacity-50'
        )}
      >
        {fileName}
      </span>
      <div className='shrink-0 h-6 flex items-center justify-end'>
        {isDeleted ? (
          <button
            type='button'
            aria-label={`復元 ${fileName}`}
            className='text-warning hover:text-warning/80 p-0.5 rounded-sm transition-colors'
            onClick={(e) => {
              e.stopPropagation();
              onRestore();
            }}
          >
            <RotateCcw className='w-3 h-3' />
          </button>
        ) : (
          <>
            <span className='text-xs text-muted-foreground group-hover/row:hidden'>
              {entryCount > 0 ? `${entryCount} 件` : '…'}
            </span>
            {!hoverNone && (
              <button
                type='button'
                aria-label={`削除 ${fileName}`}
                className='hidden group-hover/row:flex text-muted-foreground hover:text-destructive p-0.5 rounded-sm transition-colors'
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
              >
                <X className='w-3 h-3' />
              </button>
            )}
          </>
        )}
      </div>
    </SwipeActionRow>
  );
}
