import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../../UnifiedModal';
import { COLLECTED_FILE_SET_WORDING } from '../../../utils/collected/collectedFileSetView';

export type CollectedFilesDeleteDialogKind = 'delete' | 'discard';

interface Props {
  open: boolean;
  /** 'delete' = 完了済み束の削除、'discard' = 受信途中の束の破棄。閉じている間は呼び出し側が null を渡す想定 */
  kind: CollectedFilesDeleteDialogKind | null;
  /** 実行中。二度押しと誤操作での離脱を止める */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 受信途中の束を破棄する確認。`COLLECTED_FILE_SET_WORDING` には無い文言（U0 は削除確認しか
 * 持たない）。**破棄も確認を要る**と判断した根拠: キャンバス（B1）は「破棄」ボタンを
 * 非破壊色（outline）にしているが、既存の `UploadCancelModal` も同じく非破壊色の「中止する」
 * ボタンに確認を要求しており、この案件では「ボタンの色」と「確認の要否」は連動していない。
 * 受信途中でも届いた分の実体ファイルを消す操作である以上、確認ありに寄せる
 */
const DISCARD_WORDING = {
  heading: '受信中の作品ファイルを破棄しますか？',
  body: [
    'まだ全部は届いていない作品ファイルを削除します。',
    '採録そのものは残ります。拡張機能からまた採録すると再送されます。'
  ]
};

/**
 * 作品ファイル（束）の削除・破棄の確認。`CollectedDeleteDialog`（採録そのものの削除）と
 * 同型: `UnifiedModal` + `role='alertdialog'`、背景クリックでは閉じない。
 *
 * kind='delete' は完了済み束の削除（文言は `COLLECTED_FILE_SET_WORDING.deleteConfirm`。
 * 実行ボタンは destructive）。kind='discard' は受信途中の束の破棄（実行ボタンは非 destructive
 * — 削除ほど重い操作ではないため色を分ける。上の DISCARD_WORDING の注記参照）
 */
export function CollectedFilesDeleteDialog({
  open,
  kind,
  busy = false,
  onConfirm,
  onCancel
}: Props) {
  if (kind === null) return null;

  const { heading, body } =
    kind === 'delete' ? COLLECTED_FILE_SET_WORDING.deleteConfirm : DISCARD_WORDING;
  const confirmLabel = kind === 'delete' ? '削除する' : '破棄する';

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
        <div className='mt-4 flex justify-end gap-2'>
          <Button type='button' variant='outline' onClick={onCancel} disabled={busy}>
            キャンセル
          </Button>
          <Button
            type='button'
            variant={kind === 'delete' ? 'destructive' : 'default'}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
