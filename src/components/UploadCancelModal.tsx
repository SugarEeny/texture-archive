import { Button } from '@/components/ui/button';
import { UnifiedModal } from './UnifiedModal';
import type { UploadJob } from '../contexts/UploadQueueContext';

interface Props {
  open: boolean;
  job: UploadJob | null;
  onConfirm: (deleteContent: boolean) => void;
  onCancel: () => void;
}

export function UploadCancelModal({ open, job, onConfirm, onCancel }: Props) {
  if (!job) return null;

  const isCreate = job.mode === 'create';

  return (
    <UnifiedModal
      open={open}
      onOpenChange={(v) => !v && onCancel()}
      closeOnBackdropClick={false}
      className='w-full sm:max-w-md p-6 space-y-4'
    >
      <div role='alertdialog' aria-modal='true'>
        <h2 className='text-lg font-semibold'>アップロードをキャンセル</h2>
        <p className='text-sm text-muted-foreground mt-2'>
          {isCreate
            ? `「${job.contentTitle}」のアップロードをキャンセルします。作品も削除しますか?`
            : `「${job.contentTitle}」へのファイルアップロードを中止します。よろしいですか?`}
        </p>
        <div className='flex justify-end gap-2 mt-4'>
          <Button variant='outline' onClick={onCancel}>
            アップロード再開
          </Button>
          <Button
            variant={isCreate ? 'destructive' : 'default'}
            onClick={() => onConfirm(isCreate)}
          >
            {isCreate ? '削除する' : '中止する'}
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
