import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';
import { buildPriceRecordDeleteMessage } from '../../utils/priceRecordRows';
import type { ContentDetailPriceRecord } from '../../types/ui';

interface Props {
  open: boolean;
  /** 閉じている間は null。開く時に何を消すのかが確定する */
  target: ContentDetailPriceRecord | null;
  /** 削除の実行中。二度押しと誤操作での離脱を止める */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 価格記録の削除確認。`CollectedDeleteDialog` と同型（`UnifiedModal` +
 * `role='alertdialog'`、背景クリックでは閉じない）。
 *
 * **文面は `buildPriceRecordDeleteMessage` が組む。** ここは受け取った行を並べるだけ。
 * 採録の削除と違い、警告枠は常に出す（支出の集計から外れる・元に戻せないの2点が必ず付く）。
 *
 * 警告は**枠**に置く（design_system §1.4。アクセントは面 / 警告は枠）。
 */
export function PriceRecordDeleteDialog({
  open,
  target,
  busy = false,
  onConfirm,
  onCancel
}: Props) {
  if (target === null) return null;

  const { heading, body, warning } = buildPriceRecordDeleteMessage(target);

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
        <div className='mt-4 flex flex-col gap-1 rounded-lg border border-warning bg-warning-soft p-3'>
          {warning.map((line) => (
            <p key={line} className='text-xs leading-[18px]'>
              {line}
            </p>
          ))}
        </div>
        <div className='mt-4 flex justify-end gap-2'>
          <Button type='button' variant='outline' onClick={onCancel} disabled={busy}>
            キャンセル
          </Button>
          <Button type='button' variant='destructive' onClick={onConfirm} disabled={busy}>
            削除する
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
