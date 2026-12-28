import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';
import { formatSize } from '../../utils/fileUtils';

interface CleanupConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  /** 解放される見込みのバイト数 */
  bytes: number;
  onConfirm: () => void;
  onCancel: () => void;
}

/** 削除実行前の確認。対象サイズを必ず提示する */
export function CleanupConfirmDialog({
  open,
  title,
  description,
  bytes,
  onConfirm,
  onCancel
}: CleanupConfirmDialogProps) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={(v) => !v && onCancel()}
      closeOnBackdropClick={false}
      className='w-full sm:max-w-md p-6 space-y-4'
    >
      <div role='alertdialog' aria-modal='true'>
        <h2 className='text-lg font-semibold'>{title}</h2>
        <p className='mt-2 text-sm text-muted-foreground'>
          {description}
          {bytes > 0 && ` 約 ${formatSize(bytes)} が解放されます。`}
        </p>
        <div className='mt-4 flex justify-end gap-2'>
          <Button variant='outline' onClick={onCancel}>
            キャンセル
          </Button>
          <Button variant='destructive' onClick={onConfirm}>
            削除する
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
