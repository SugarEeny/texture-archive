import { useMemo } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { ExistingFileRowActions } from './ExistingFileRowActions';
import { SwipeActionRow } from '../../common/SwipeActionRow';
import { buildFileRowSwipeActions } from '../../add-purchase/FileSlotTabContent/fileRowSwipeActions';
import { useHoverNone } from '../../../hooks/useHoverNone';

interface ExistingFileRowProps {
  fileName: string;
  fileSize?: number | null;
  isDeleted: boolean;
  onDelete: () => void;
  onRestore: () => void;
  /** image タイプ: サムネ選択コールバック。あると行がクリック可能になる */
  onPick?: () => void;
  /** 現在このファイルがサムネとして設定済みか（CheckCircle 表示用） */
  isThumbnail?: boolean;
  /** スロットにサムネが設定済みか（click=未設定時のみ / dblclick=常時 の制御） */
  hasThumbnail?: boolean;
}

export function ExistingFileRow({
  fileName,
  fileSize,
  isDeleted,
  onDelete,
  onRestore,
  onPick,
  isThumbnail,
  hasThumbnail
}: ExistingFileRowProps) {
  const hoverNone = useHoverNone();
  // 削除予定の行はスワイプ不可（復元ボタンは常時表示）。タッチ時のタップは何もしない
  const actions = useMemo(
    () =>
      isDeleted
        ? []
        : buildFileRowSwipeActions({
            name: fileName,
            onThumbnail: onPick && !isThumbnail ? onPick : undefined,
            onDelete
          }),
    [isDeleted, fileName, onPick, isThumbnail, onDelete]
  );
  return (
    <SwipeActionRow
      actions={actions}
      fullSwipeKey='delete'
      stripClassName='-my-2 -mr-3 ml-3'
      className={cn(
        'group/row flex items-center gap-2 px-3 py-2 hover:bg-accent transition-colors',
        onPick && 'cursor-pointer'
      )}
      onClick={() => {
        if (!hoverNone && onPick && !hasThumbnail) onPick();
      }}
      onDoubleClick={() => {
        if (!hoverNone && onPick) onPick();
      }}
    >
      <span
        className={cn(
          'flex-1 min-w-0 text-xs truncate flex items-center gap-1',
          isDeleted && 'line-through opacity-50'
        )}
      >
        <span className='truncate'>{fileName}</span>
        {isThumbnail && (
          <CheckCircle2
            data-testid='thumbnail-inline-icon'
            className='shrink-0 w-3 h-3 text-primary'
          />
        )}
      </span>
      <div className='shrink-0 h-6 flex items-center justify-end'>
        <ExistingFileRowActions
          fileName={fileName}
          fileSize={fileSize}
          isDeleted={isDeleted}
          onDelete={onDelete}
          onRestore={onRestore}
        />
      </div>
    </SwipeActionRow>
  );
}
