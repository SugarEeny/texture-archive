import { useCallback, useMemo } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatSize, isPreviewableEntry, ZipEntryInfo } from '../../../utils/fileUtils';
import { extractEntryBlob } from '../../../utils/zipEntry';
import { useHoverNone } from '../../../hooks/useHoverNone';
import { SwipeActionRow } from '../../common/SwipeActionRow';
import { buildFileRowSwipeActions } from './fileRowSwipeActions';

interface ArchiveEntryRowProps {
  archiveFile: File;
  entry: ZipEntryInfo;
  isThumbnail: boolean;
  hasThumbnail: boolean;
  onSetThumbnail: (file: File, previewUrl: string, entryName?: string) => void;
}

export function ArchiveEntryRow({
  archiveFile,
  entry,
  isThumbnail,
  hasThumbnail,
  onSetThumbnail
}: ArchiveEntryRowProps) {
  const isPreviewable = isPreviewableEntry(entry);
  const hoverNone = useHoverNone();
  const displayName =
    entry.pdfPage != null ? entry.name : (entry.name.split('/').pop() ?? entry.name);

  const doExtract = useCallback(async () => {
    if (!isPreviewable) return;
    try {
      const blob = await extractEntryBlob(archiveFile, entry);
      const url = URL.createObjectURL(blob);
      // thumbnailFile は常にサムネ画像本体。元アーカイブは入れない。
      const thumbFile = new File([blob], entry.name, { type: blob.type || 'image/jpeg' });
      onSetThumbnail(thumbFile, url, entry.name);
    } catch {
      /* ignore */
    }
  }, [isPreviewable, archiveFile, entry, onSetThumbnail]);

  // サムネイル固定済みの場合はシングルクリックでは変更しない。タッチ端末のタップは何もしない
  const handleClick = () => {
    if (!hoverNone && !hasThumbnail) doExtract();
  };
  // ダブルクリックは強制上書き
  const handleDoubleClick = () => {
    if (!hoverNone) doExtract();
  };

  const canSetThumbnail = isPreviewable && !isThumbnail;
  const actions = useMemo(
    () =>
      buildFileRowSwipeActions({
        name: displayName,
        onThumbnail: canSetThumbnail ? doExtract : undefined
      }),
    [displayName, canSetThumbnail, doExtract]
  );

  return (
    <SwipeActionRow
      actions={actions}
      stripClassName='-my-2 -mr-3 ml-3'
      data-testid='entry-row'
      className={cn(
        'group/row flex items-center gap-2 pl-8 pr-3 py-2 hover:bg-accent transition-colors cursor-default select-none',
        !isPreviewable && 'opacity-50'
      )}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
    >
      <span className='flex-1 min-w-0 text-xs truncate flex items-center gap-1'>
        <span className='truncate'>{displayName}</span>
        {isThumbnail && (
          <CheckCircle2
            data-testid='thumbnail-inline-icon'
            className='shrink-0 w-3 h-3 text-primary'
          />
        )}
      </span>
      {/* PDF ページエントリはバイトサイズを持たないため非表示 */}
      {entry.pdfPage == null && (
        <div className='shrink-0 h-6 flex items-center justify-end'>
          <span className='text-xs text-muted-foreground'>{formatSize(entry.size)}</span>
        </div>
      )}
    </SwipeActionRow>
  );
}
