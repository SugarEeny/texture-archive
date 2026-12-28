import { useMemo } from 'react';
import { X } from 'lucide-react';
import { formatSize } from '../../../utils/fileUtils';
import { SwipeActionRow } from '../../common/SwipeActionRow';
import { buildFileRowSwipeActions } from '../../add-purchase/FileSlotTabContent/fileRowSwipeActions';
import { useHoverNone } from '../../../hooks/useHoverNone';

interface NewFileRowProps {
  file: File;
  onRemove: () => void;
}

export function NewFileRow({ file, onRemove }: NewFileRowProps) {
  const hoverNone = useHoverNone();
  // 即時削除なので引ききりは付けない
  const actions = useMemo(
    () => buildFileRowSwipeActions({ name: file.name, onDelete: onRemove }),
    [file.name, onRemove]
  );
  return (
    // 「新規追加された」= 未保存の変更。アクセント（選択）ではなく警告の枠で示す（§1.4）
    <SwipeActionRow
      actions={actions}
      stripClassName='-my-2 -mr-3 ml-3'
      className='flex items-center gap-2 border-l-2 border-warning px-3 py-2'
    >
      <span className='flex-1 truncate text-xs'>{file.name}</span>
      <span className='shrink-0 text-xs text-muted-foreground'>{formatSize(file.size)}</span>
      {!hoverNone && (
        <button
          type='button'
          aria-label={`新規ファイルを削除 ${file.name}`}
          className='shrink-0 text-muted-foreground hover:text-destructive p-0.5 rounded-sm transition-colors'
          onClick={onRemove}
        >
          <X className='w-3 h-3' />
        </button>
      )}
    </SwipeActionRow>
  );
}
