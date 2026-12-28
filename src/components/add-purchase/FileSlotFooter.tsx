import { Maximize2, FileSearch } from 'lucide-react';
import { formatSize } from '../../utils/fileUtils';
import type { FileSlot } from '../../utils/fileUtils';
import { slotFileCount, slotTotalBytes } from '../../utils/fileSlotContent';

interface Props {
  fileSlots: FileSlot[];
  /** 渡されたときだけ拡大ボタンを出す（出す条件は呼び出し側が決める） */
  onOpenModal?: () => void;
  /** 選択中スロットでメタデータが見つかっているときだけ渡される（取り込みダイアログの再表示） */
  onOpenMetadata?: () => void;
}

export function FileSlotFooter({ fileSlots, onOpenModal, onOpenMetadata }: Props) {
  // 件数・容量は採録の作品ファイル（宣言の件数・容量）も数える
  const totalCount = fileSlots.reduce((sum, s) => sum + slotFileCount(s), 0);
  const totalSize = fileSlots.reduce((sum, s) => sum + slotTotalBytes(s), 0);

  return (
    <div className='shrink-0 flex items-center justify-between px-3 py-1.5 min-h-9 border-t border-border'>
      <span className='text-xs text-muted-foreground'>
        {totalCount > 0 ? `${totalCount} 件 / ${formatSize(totalSize)}` : ''}
      </span>
      <div className='flex items-center gap-1'>
        {onOpenMetadata && (
          <button
            type='button'
            aria-label='メタデータを取り込む'
            title='メタデータを取り込む'
            className='p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded-sm transition-colors'
            onClick={onOpenMetadata}
          >
            <FileSearch className='w-3.5 h-3.5' />
          </button>
        )}
        {onOpenModal && (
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
