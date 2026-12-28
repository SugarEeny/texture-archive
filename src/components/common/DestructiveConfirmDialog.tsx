import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';

interface Props {
  open: boolean;
  heading: string;
  body: string[];
  /** 警告の各行（段落）。無ければ警告枠を出さない */
  warning: string[] | null;
  confirmLabel: string;
  /** 削除の実行中。二度押しと誤操作での離脱を止める */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 削除など取り消せない操作の確認の共通部品（見た目だけ。取り込み・ブックマークリストで使う。文面は `buildCollectedDeleteMessage` / `buildPublisherDeleteMessage` 等が組む）。
 * `contents/PermanentDeleteDialog` と同型（`UnifiedModal` + `role='alertdialog'`、背景クリックでは閉じない）。
 * 採録の削除確認（`CollectedDeleteDialog`）はこれの包み。
 * 警告は枠に置く（design_system §1.4。アクセントは面 / 警告は枠）。
 */
export function DestructiveConfirmDialog({
  open,
  heading,
  body,
  warning,
  confirmLabel,
  busy = false,
  onConfirm,
  onCancel
}: Props) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={(v) => !v && !busy && onCancel()}
      closeOnBackdropClick={false}
      className='w-full space-y-4 p-6 sm:max-w-md'
    >
      <div role='alertdialog' aria-modal='true'>
        <h2 className='text-lg font-semibold'>{heading}</h2>
        <div className='mt-2 flex flex-col gap-1'>
          {body.map((line) => (
            <p key={line} className='text-sm text-muted-foreground'>
              {line}
            </p>
          ))}
        </div>
        {warning !== null && (
          <div className='mt-4 flex flex-col gap-1 rounded-lg border border-warning bg-warning-soft p-3'>
            {warning.map((line) => (
              <p key={line} className='text-xs leading-[18px]'>
                {line}
              </p>
            ))}
          </div>
        )}
        <div className='mt-4 flex justify-end gap-2'>
          <Button type='button' variant='outline' onClick={onCancel} disabled={busy}>
            キャンセル
          </Button>
          <Button type='button' variant='destructive' onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
