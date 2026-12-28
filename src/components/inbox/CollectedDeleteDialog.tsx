import { DestructiveConfirmDialog } from '../common/DestructiveConfirmDialog';
import {
  buildCollectedDeleteMessage,
  type CollectedDeleteTarget
} from '../../utils/collected/collectedDeletion';

interface Props {
  open: boolean;
  /** 閉じている間は null。開く時に何を消すのかが確定する */
  target: CollectedDeleteTarget | null;
  /** 削除の実行中。二度押しと誤操作での離脱を止める */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 採録の削除確認。見た目は共通部品 `DestructiveConfirmDialog` に任せる。
 *
 * **文面は `buildCollectedDeleteMessage` が組む。** ここは対象から文面と確定ボタンの文言を
 * 決めて渡すだけで、「何が消えるか」の判断（紐付け済み・購入あり・購入が不明）は純関数側に置いてある。
 */
export function CollectedDeleteDialog({ open, target, busy = false, onConfirm, onCancel }: Props) {
  if (target === null) return null;

  const message = buildCollectedDeleteMessage(target);
  const confirmLabel = target.kind === 'bulk' ? `${target.count} 件を削除する` : '削除する';

  return (
    <DestructiveConfirmDialog
      open={open}
      {...message}
      confirmLabel={confirmLabel}
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
