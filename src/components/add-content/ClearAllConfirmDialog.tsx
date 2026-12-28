import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';

interface Props {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** 追加ページの「すべてクリア」の確認。消すと戻せないので、背景クリックでは閉じない */
export function ClearAllConfirmDialog({ open, onConfirm, onCancel }: Props) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={(v) => !v && onCancel()}
      closeOnBackdropClick={false}
      className='w-full sm:max-w-md p-6 space-y-4'
    >
      <div role='alertdialog' aria-modal='true'>
        <h2 className='text-lg font-semibold'>入力をすべてクリア</h2>
        <p className='text-sm text-muted-foreground mt-2'>
          入力した内容・追加したファイル・記事の下書きをすべて消します。元に戻せません。
        </p>
        <div className='flex justify-end gap-2 mt-4'>
          <Button variant='outline' onClick={onCancel}>
            キャンセル
          </Button>
          <Button variant='destructive' onClick={onConfirm}>
            クリア
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
