import { useId } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MasterDialogActionsMenu } from './MasterDialogActionsMenu';
import type { MasterDialogActions, MasterDialogDelete } from './types';

interface Props {
  onCancel: () => void;
  onSave: () => void;
  /** 保存を止める（未入力・未変更・保存中など）。条件は呼び出し側が持つ */
  saveDisabled?: boolean;
  saveLabel?: string;
  /** 保存・キャンセル以外の操作。ラベル・可否・実行はページが決める */
  actions?: MasterDialogActions;
}

/**
 * 直置きの「削除」。`menu` が無く削除だけの画面用。削除できないときは disabled にし、
 * 理由は `aria-describedby` でフッター上の 1 行（`reasonId`）に結ぶ
 */
function DirectDeleteButton({
  onDelete,
  disabledReason,
  reasonId
}: MasterDialogDelete & { reasonId: string }) {
  const blocked = disabledReason !== undefined;
  return (
    <Button
      type='button'
      variant='ghost'
      onClick={onDelete}
      disabled={blocked}
      aria-describedby={blocked ? reasonId : undefined}
      // ghost の dark:hover:bg-accent/50 を、同じ dark の destructive で置き換える
      className='text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/20'
    >
      <Trash2 size={16} aria-hidden='true' />
      削除
    </Button>
  );
}

/**
 * マスタの編集ダイアログのフッター（`ModalScrollLayout` の `footer` に置く）。上に「エラー / 削除できない理由」の行、下に 1 行で
 * 「左: 副操作 / 右: キャンセル・保存」を並べる。
 *
 * - 左の副操作: `actions.menu` が 1 件以上なら「⋯」（削除はメニュー内）、無ければ `actions.delete`
 *   だけの直置き削除ボタン。どちらも無ければ左は作らず、従来どおり右寄せ
 * - 上の行: `actions.error` は role=alert。直置き削除が disabled のときの理由は静的な説明なので
 *   alert にしない。両方あるときは新しい結果であるエラーを先に、理由は削除ボタンのすぐ上に置く
 *   （メニューのときは理由を項目の中に出すので、ここには出さない）
 * - SP（ダイアログ内側 295px）でも 1 行に収まる: 左は削除（約 76px）か「⋯」（36px）、
 *   右はキャンセル + 保存する（約 198px）
 */
export function MasterDialogFooter({
  onCancel,
  onSave,
  saveDisabled = false,
  saveLabel = '保存する',
  actions
}: Props) {
  const reasonId = useId();
  const hasMenu = (actions?.menu?.length ?? 0) > 0;
  const del = actions?.delete;
  const directDelete = !hasMenu && del;
  const reason = directDelete ? del.disabledReason : undefined;
  const error = actions?.error;
  const hasLeft = hasMenu || Boolean(del);

  return (
    <div className='flex flex-col gap-2'>
      {error && (
        <p role='alert' className='text-xs text-destructive'>
          {error}
        </p>
      )}
      {reason !== undefined && (
        <p id={reasonId} className='text-xs text-muted-foreground'>
          {reason}
        </p>
      )}
      <div
        className={hasLeft ? 'flex items-center justify-between gap-2' : 'flex justify-end gap-2'}
      >
        {hasLeft && (
          <div className='flex items-center gap-2'>
            {hasMenu && actions && <MasterDialogActionsMenu actions={actions} />}
            {directDelete && <DirectDeleteButton {...del} reasonId={reasonId} />}
          </div>
        )}
        <div className='flex gap-2'>
          <Button variant='ghost' onClick={onCancel}>
            キャンセル
          </Button>
          <Button onClick={onSave} disabled={saveDisabled}>
            {saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
