import { Maximize2, RotateCcw } from 'lucide-react';
import { formatSize } from '../../utils/fileUtils';

interface Props {
  existingFileCount: number;
  newFiles: File[];
  hasChanges: boolean;
  onReset: () => void;
  onOpenModal: () => void;
  showFileListButton: boolean;
}

export function EditSlotFooter({
  existingFileCount,
  newFiles,
  hasChanges,
  onReset,
  onOpenModal,
  showFileListButton
}: Props) {
  const totalCount = existingFileCount + newFiles.length;
  const newFilesSize = newFiles.reduce((sum, f) => sum + f.size, 0);

  return (
    <div className='shrink-0 flex items-center justify-between px-3 py-1.5 min-h-9 border-t border-border'>
      <span data-testid='file-count-text' className='text-xs text-muted-foreground'>
        {totalCount > 0 ? `${totalCount} 件 / ${formatSize(newFilesSize)}` : ''}
      </span>
      <div className='flex items-center gap-1'>
        {hasChanges && (
          <button
            type='button'
            aria-label='リセット'
            title='リセット'
            className='p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded-sm transition-colors'
            onClick={onReset}
          >
            <RotateCcw className='w-3.5 h-3.5' />
          </button>
        )}
        {showFileListButton && (
          <button
            type='button'
            aria-label='リストを拡大表示'
            title='リストを拡大表示'
            className='p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded-sm transition-colors'
            onClick={onOpenModal}
          >
            <Maximize2 className='w-3.5 h-3.5' />
          </button>
        )}
      </div>
    </div>
  );
}
