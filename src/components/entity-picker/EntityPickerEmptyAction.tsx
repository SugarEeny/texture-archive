import { Plus, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface EntityPickerEmptyActionProps {
  /** 前後の空白を落とした検索文字列。ボタンの文言と確定値の両方に使う */
  query: string;
  /** 渡されたときはこちらを出す（series）。DB へは作らず、名前を確定して閉じるだけ */
  onUseQueryAsNew?: () => void;
  /** 作成画面へ進む（creator / publisher） */
  onCreate: () => void;
}

/**
 * 候補が0件かつ検索文字列があるときの導線。
 *
 * 出す条件（`canAct`）は呼び出し側が判定する。ここは「どちらのボタンを出すか」だけを持つ:
 * `onUseQueryAsNew` があれば**マスタへ作らずに名前を確定する**（シリーズは title しか項目が
 * 無く、途中離脱で作品0件の孤児が残るのを避けるため）。無ければ従来どおり作成画面へ進む。
 */
export function EntityPickerEmptyAction({
  query,
  onUseQueryAsNew,
  onCreate
}: EntityPickerEmptyActionProps) {
  return (
    <div className='flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground'>
      <p>該当する候補がありません</p>
      {onUseQueryAsNew ? (
        <Button variant='outline' onClick={onUseQueryAsNew}>
          <Plus size={14} />
          {`「${query}」を新規シリーズとして使う`}
        </Button>
      ) : (
        <Button variant='outline' onClick={onCreate}>
          <UserPlus size={14} />
          {`「${query}」を作成`}
        </Button>
      )}
    </div>
  );
}
