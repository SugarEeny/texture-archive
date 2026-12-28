import { useMemo } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ZipEntryInfo } from '../../../utils/fileUtils';
import { useHoverNone } from '../../../hooks/useHoverNone';
import { SwipeActionRow } from '../../common/SwipeActionRow';
import { ArchiveEntryRow } from './ArchiveEntryRow';
import { buildFileRowSwipeActions } from './fileRowSwipeActions';

interface ArchiveFileGroupProps {
  file: File;
  slotId: string;
  fileIndex: number;
  archiveKey: string;
  entries: ZipEntryInfo[];
  collapsedZips: Set<string>;
  thumbnailFile: File | null;
  thumbnailEntryName?: string;
  onSetThumbnail: (file: File, previewUrl: string, entryName?: string) => void;
  onRemoveFile: (slotId: string, fileIndex: number) => void;
  onZipToggle: (key: string) => void;
}

export function ArchiveFileGroup({
  file,
  slotId,
  fileIndex,
  archiveKey,
  entries,
  collapsedZips,
  thumbnailFile,
  thumbnailEntryName,
  onSetThumbnail,
  onRemoveFile,
  onZipToggle
}: ArchiveFileGroupProps) {
  const isExpanded = !collapsedZips.has(archiveKey);
  const hoverNone = useHoverNone();
  const actions = useMemo(
    () =>
      buildFileRowSwipeActions({
        name: file.name,
        onDelete: () => onRemoveFile(slotId, fileIndex)
      }),
    [file.name, slotId, fileIndex, onRemoveFile]
  );
  return (
    <>
      <SwipeActionRow
        actions={actions}
        stripClassName='-my-2 -mr-3 ml-3'
        data-testid='archive-header'
        className='group/row flex items-center gap-2 px-3 py-2 hover:bg-accent transition-colors select-none cursor-pointer'
        onClick={() => onZipToggle(archiveKey)}
      >
        <ChevronDown
          className={cn(
            'w-3.5 h-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
            !isExpanded && '-rotate-90'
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
              title='削除'
              className='hidden group-hover/row:flex text-muted-foreground hover:text-destructive transition-colors p-0.5'
              onClick={(e) => {
                e.stopPropagation();
                onRemoveFile(slotId, fileIndex);
              }}
            >
              <X className='w-3.5 h-3.5' />
            </button>
          )}
        </div>
      </SwipeActionRow>
      {isExpanded &&
        entries.map((entry) => (
          <ArchiveEntryRow
            key={entry.name}
            archiveFile={file}
            entry={entry}
            isThumbnail={thumbnailFile === file && thumbnailEntryName === entry.name}
            hasThumbnail={!!thumbnailFile}
            onSetThumbnail={onSetThumbnail}
          />
        ))}
    </>
  );
}
