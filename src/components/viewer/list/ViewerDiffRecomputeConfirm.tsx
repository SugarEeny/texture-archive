/**
 * 責務: 手動修正済みの家族を再計算しようとしたとき（409）の確認段。状態行の下に差し込む
 * 利用元: ViewerDiffListBody（予定）
 * 依存: なし（表示のみ。確定時の discardEdits 付き再計算は呼び出し元が持つ）
 * 注意: デザイン出典: キャンバス A-1。**入れ子モーダルにしない**（`RestoreConfirmDialog` /
 *       `ComicInfoWriteFooter` の確認段と同じ流儀 — ギャラリーモーダルの中に別のモーダルを
 *       重ねない）。警告は枠で示す（design_system §7.3）。`open` でなければ何も描かない。
 */
import { Button } from '../../ui/button';

interface Props {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  busy: boolean;
}

const HEADING_ID = 'diff-recompute-confirm-heading';

export function ViewerDiffRecomputeConfirm({ open, onConfirm, onCancel, busy }: Props) {
  if (!open) return null;

  return (
    <div
      role='group'
      aria-labelledby={HEADING_ID}
      data-testid='diff-recompute-confirm'
      className='mx-4 mt-2 space-y-2 rounded-lg border border-warning p-3'
    >
      <div className='space-y-1'>
        <p id={HEADING_ID} className='text-sm font-semibold text-warning'>
          手動修正があります
        </p>
        <p className='text-xs text-muted-foreground'>
          計算し直すと、手で直したグループは消えます。
        </p>
      </div>
      <div className='flex justify-end gap-2'>
        <Button type='button' onClick={onConfirm} disabled={busy}>
          手直しを捨てて計算し直す
        </Button>
        <Button type='button' variant='ghost' onClick={onCancel} disabled={busy}>
          やめる
        </Button>
      </div>
    </div>
  );
}
