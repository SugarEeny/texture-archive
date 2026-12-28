import { RotateCcw, X } from 'lucide-react';
import { formatSize } from '../../../utils/fileUtils';
import { useHoverNone } from '../../../hooks/useHoverNone';

interface Props {
  fileName: string;
  fileSize?: number | null;
  isDeleted: boolean;
  onDelete: () => void;
  onRestore: () => void;
}

export function ExistingFileRowActions({
  fileName,
  fileSize,
  isDeleted,
  onDelete,
  onRestore
}: Props) {
  const hoverNone = useHoverNone();
  if (isDeleted) {
    return (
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
    );
  }
  return (
    <>
      {fileSize != null && (
        <span className='text-xs text-muted-foreground group-hover/row:hidden'>
          {formatSize(fileSize)}
        </span>
      )}
      {!hoverNone && (
        <button
          type='button'
          aria-label={`削除 ${fileName}`}
          className='hidden group-hover/row:flex text-muted-foreground hover:text-destructive p-0.5 rounded-sm transition-colors opacity-0 group-hover/row:opacity-100'
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          <X className='w-3 h-3' />
        </button>
      )}
    </>
  );
}
