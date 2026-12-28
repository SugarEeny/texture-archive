import { UnifiedModal } from '../../UnifiedModal';
import type { CarryoverCandidate } from '../../../services/api/carryoverApi';
import type { CarryoverFieldId, CarryoverRow } from '../../../utils/carryover/carryoverTypes';
import { CarryoverDialogContent } from './CarryoverDialogContent';

interface Props {
  /** null なら閉じている。候補が決まった時だけ中身を作る */
  candidate: CarryoverCandidate | null;
  rows: CarryoverRow[];
  onCancel: () => void;
  onConfirm: (checked: Set<CarryoverFieldId>) => void;
}

/**
 * 似ている作品からフォーム値を引き継ぐダイアログの殻。
 *
 * 中身は `candidate` がある間だけマウントする。閉じている間の再レンダーが無くなるのに加えて、
 * 「開いた時点の空欄状態で初期チェックが決まる」という仕様が自動で満たされる
 * （中身の初期チェックは useState の初期化関数で1回だけ作るので、
 * マウントし直さないと前回開いたときの古いチェック状態がそのまま残ってしまう）。
 */
export function CarryoverDialog({ candidate, rows, onCancel, onConfirm }: Props) {
  return (
    <UnifiedModal
      open={candidate !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      className='p-0'
    >
      {candidate && (
        <CarryoverDialogContent
          candidate={candidate}
          rows={rows}
          onCancel={onCancel}
          onConfirm={onConfirm}
        />
      )}
    </UnifiedModal>
  );
}
