import { useMemo } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { formatSize, type ZipEntryInfo } from '../../../utils/fileUtils';
import { SwipeActionRow } from '../../common/SwipeActionRow';
import { buildFileRowSwipeActions } from '../../add-purchase/FileSlotTabContent/fileRowSwipeActions';
import { useHoverNone } from '../../../hooks/useHoverNone';

interface NewFileArchiveGroupProps {
  slotId: string;
  file: File;
  fileIndex: number;
  entries: ZipEntryInfo[];
  isCollapsed: boolean;
  onRemove: () => void;
  onToggle: () => void;
}

export function NewFileArchiveGroup({
  file,
  entries,
  isCollapsed,
  onRemove,
  onToggle
}: NewFileArchiveGroupProps) {
  const hoverNone = useHoverNone();
  const actions = useMemo(
    () => buildFileRowSwipeActions({ name: file.name, onDelete: onRemove }),
    [file.name, onRemove]
  );
  return (
    <>
      <SwipeActionRow
        actions={actions}
        stripClassName='-my-2 -mr-3 ml-3'
        data-testid='new-archive-header'
        className='group/row flex cursor-pointer items-center gap-2 border-l-2 border-warning px-3 py-2 transition-colors hover:bg-accent'
        onClick={onToggle}
      >
        <ChevronDown
          className={cn(
            'w-3.5 h-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
            isCollapsed && '-rotate-90'
          )}
        />
        <span className='flex-1 min-w-0 text-xs font-medium truncate'>{file.name}</span>
        <div className='shrink-0 h-6 flex items-center justify-end'>
          <span className='text-xs text-muted-foreground group-hover/row:hidden'>
            {entries.length > 0 ? `${entries.length} 件` : '…'}
          </span>
          {!hoverNone && (
            <button
              type='button'
              aria-label={`新規ファイルを削除 ${file.name}`}
              className='hidden group-hover/row:flex text-muted-foreground hover:text-destructive p-0.5 rounded-sm transition-colors'
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
            >
              <X className='w-3 h-3' />
            </button>
          )}
        </div>
      </SwipeActionRow>
      {!isCollapsed &&
        entries.map((entry) => {
          const displayName = entry.name.split('/').pop() ?? entry.name;
          return (
            <div
              key={entry.name}
              className='flex items-center gap-2 border-l-2 border-warning py-2 pr-3 pl-8 transition-colors hover:bg-accent'
            >
              <span className='flex-1 min-w-0 text-xs truncate'>{displayName}</span>
              {/* PDF ページエントリはバイトサイズを持たないため非表示（ArchiveEntryRow と同様） */}
              {entry.pdfPage == null && (
                <span className='shrink-0 text-xs text-muted-foreground'>
                  {formatSize(entry.size)}
                </span>
              )}
            </div>
          );
        })}
    </>
  );
}
