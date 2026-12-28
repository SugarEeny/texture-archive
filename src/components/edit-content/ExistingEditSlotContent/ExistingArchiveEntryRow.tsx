import { useMemo } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatSize } from '../../../utils/fileUtils';
import { ExistingFileRowActions } from './ExistingFileRowActions';
import { SwipeActionRow } from '../../common/SwipeActionRow';
import { buildFileRowSwipeActions } from '../../add-purchase/FileSlotTabContent/fileRowSwipeActions';
import { useHoverNone } from '../../../hooks/useHoverNone';
import type { ArchiveEntry } from '../../../types/ui';

interface ExistingArchiveEntryRowProps {
  entry: ArchiveEntry;
  isImage: boolean;
  isThumbnail: boolean;
  hasThumbnail: boolean;
  isDeleted?: boolean;
  onPick: () => void;
  onDelete?: () => void;
  onRestore?: () => void;
}

export function ExistingArchiveEntryRow({
  entry,
  isImage,
  isThumbnail,
  hasThumbnail,
  isDeleted = false,
  onPick,
  onDelete,
  onRestore
}: ExistingArchiveEntryRowProps) {
  const displayName = entry.name.split('/').pop() ?? entry.name;
  const hoverNone = useHoverNone();
  const handleClick = () => {
    if (!hoverNone && isImage && !hasThumbnail && !isDeleted) onPick();
  };
  const handleDoubleClick = () => {
    if (!hoverNone && isImage && !isDeleted) onPick();
  };
  // 削除予定の行はスワイプ不可。削除はホバー削除（onDelete + onRestore）がある行だけ
  const canDelete = !!onDelete && !!onRestore;
  const actions = useMemo(
    () =>
      isDeleted
        ? []
        : buildFileRowSwipeActions({
            name: displayName,
            onThumbnail: isImage && !isThumbnail ? onPick : undefined,
            onDelete: canDelete ? onDelete : undefined
          }),
    [isDeleted, displayName, isImage, isThumbnail, onPick, canDelete, onDelete]
  );

  return (
    <SwipeActionRow
      actions={actions}
      fullSwipeKey='delete'
      stripClassName='-my-2 -mr-3 ml-3'
      data-testid='existing-entry-row'
      className={cn(
        'group/row flex items-center gap-2 pl-8 pr-3 py-2 hover:bg-accent transition-colors select-none',
        isImage && !isDeleted ? 'cursor-pointer' : 'cursor-default'
      )}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
    >
      <span
        className={cn(
          'flex-1 min-w-0 text-xs truncate flex items-center gap-1',
          isDeleted && 'line-through opacity-50'
        )}
      >
        <span className='truncate'>{displayName}</span>
        {isThumbnail && !isDeleted && (
          <CheckCircle2
            data-testid='thumbnail-inline-icon'
            className='shrink-0 w-3 h-3 text-primary'
          />
        )}
      </span>
      {onDelete && onRestore ? (
        <div className='shrink-0 h-6 flex items-center justify-end'>
          <ExistingFileRowActions
            fileName={displayName}
            fileSize={entry.size > 0 ? entry.size : null}
            isDeleted={isDeleted}
            onDelete={onDelete}
            onRestore={onRestore}
          />
        </div>
      ) : (
        entry.size > 0 && (
          <span className='shrink-0 text-xs text-muted-foreground'>{formatSize(entry.size)}</span>
        )
      )}
    </SwipeActionRow>
  );
}
