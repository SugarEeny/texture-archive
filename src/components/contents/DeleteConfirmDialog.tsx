import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';
import { DeleteBlockedBody } from './DeleteBlockedBody';
import type { DeleteBlocked } from '../../utils/deleteBlocked';

interface Props {
  open: boolean;
  title: string;
  selectedCount?: number;
  /** 入っていれば確認の代わりに「削除できません」を出す */
  blocked?: DeleteBlocked | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DeleteConfirmDialog({
  open,
  title,
  selectedCount,
  blocked,
  onConfirm,
  onCancel
}: Props) {
  const isBatch = selectedCount !== undefined && selectedCount > 0;

  return (
    <UnifiedModal
      open={open}
      onOpenChange={(v) => !v && onCancel()}
      closeOnBackdropClick={false}
      className='w-full sm:max-w-md p-6 space-y-4'
    >
      <div role='alertdialog' aria-modal='true'>
        {blocked ? (
          <DeleteBlockedBody blocked={blocked} onClose={onCancel} />
        ) : (
          <>
            <h2 className='text-lg font-semibold'>ゴミ箱へ移動しますか？</h2>
            <p className='text-sm text-muted-foreground mt-2'>
              {isBatch
                ? `選択した ${selectedCount} 件をゴミ箱に移動します。ゴミ箱ページから復元できます。`
                : `「${title}」をゴミ箱に移動します。ゴミ箱ページから復元できます。`}
            </p>
            <div className='flex justify-end gap-2 mt-4'>
              <Button variant='outline' onClick={onCancel}>
                キャンセル
              </Button>
              <Button onClick={onConfirm}>ゴミ箱へ移動</Button>
            </div>
          </>
        )}
      </div>
    </UnifiedModal>
  );
}
