import { Button } from '@/components/ui/button';
import { UnifiedModal } from '@/components/UnifiedModal';
import type { DuplicateMode } from '@/hooks/useDuplicateCompare';

interface Props {
  open: boolean;
  mode: DuplicateMode;
  keepTitle: string;
  dropTitle: string;
  /** 下見の件数から作った影響量。行ごとに 1 文 */
  impact: readonly string[];
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** 実行の確認。undo が無いので**消える情報の件数を必ず出す** */
export function DuplicateApplyConfirmDialog({
  open,
  mode,
  keepTitle,
  dropTitle,
  impact,
  busy,
  onConfirm,
  onCancel
}: Props) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={(v) => !v && onCancel()}
      // 誤操作で閉じると選び直しになるうえ、undo の無い操作なので背景クリックでは閉じない
      closeOnBackdropClick={false}
      className='w-full space-y-4 p-6 sm:max-w-md'
    >
      <div role='alertdialog' aria-modal='true'>
        <h2 className='text-lg font-semibold'>
          {mode === 'link' ? '実体の共有' : '片方を削除して統合'}
        </h2>
        <p data-testid='duplicate-confirm-summary' className='mt-2 text-sm text-muted-foreground'>
          {mode === 'link'
            ? `「${dropTitle}」のファイル実体を削除し、「${keepTitle}」の実体を参照させます。作品レコードは両方残ります。`
            : `「${dropTitle}」を完全に削除し、「${keepTitle}」に統合します。`}
        </p>
        <ul className='mt-3 space-y-1 text-xs text-muted-foreground'>
          {impact.map((line) => (
            <li key={line}>・{line}</li>
          ))}
        </ul>
        <p className='mt-3 text-xs text-destructive'>この操作は取り消せません。</p>
        <div className='mt-4 flex justify-end gap-2'>
          <Button variant='outline' disabled={busy} onClick={onCancel}>
            キャンセル
          </Button>
          <Button variant='destructive' disabled={busy} onClick={onConfirm}>
            {mode === 'link' ? '共有を実行' : '削除して統合'}
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
