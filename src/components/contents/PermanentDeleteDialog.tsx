import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';
import { DeleteBlockedBody } from './DeleteBlockedBody';
import type { DeleteBlocked } from '../../utils/deleteBlocked';

interface Props {
  open: boolean;
  /** 単一なら作品名、複数なら null（件数で見せる） */
  title: string | null;
  count: number;
  /** 入っていれば確認の代わりに「削除できません」を出す */
  blocked?: DeleteBlocked | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 完全削除の確認。`DeleteConfirmDialog`（ゴミ箱へ移動）と同型だが、
 * こちらはファイルごと消えて取り返しがつかないので確認を必須にし、
 * 複数選択時は「何件消えるのか」を必ず出す。
 */
export function PermanentDeleteDialog({ open, title, count, blocked, onConfirm, onCancel }: Props) {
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
            <h2 className='text-lg font-semibold'>完全に削除しますか？</h2>
            <p className='text-sm text-muted-foreground mt-2'>
              {title === null
                ? `選択した ${count} 件を完全に削除します。`
                : `「${title}」を完全に削除します。`}
              この操作は元に戻せません。ファイルも削除されます。
            </p>
            <div className='flex justify-end gap-2 mt-4'>
              <Button variant='outline' onClick={onCancel}>
                キャンセル
              </Button>
              <Button variant='destructive' onClick={onConfirm}>
                削除する
              </Button>
            </div>
          </>
        )}
      </div>
    </UnifiedModal>
  );
}
