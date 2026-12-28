import { memo } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '../../../lib/utils';
import { taskProgressPercent } from '../../../utils/backgroundTaskLabel';
import { MISSING_CREATOR_HINT } from '../../../utils/creators/profileView';

interface Props {
  /** 確定できる案（new / extend / end）の数。0 で実行中でもなければ何も出さない */
  total: number;
  /** 実行中の進捗。無ければ null（待機中は「0 / total」） */
  progress: { done: number; total: number } | null;
  canConfirmAll: boolean;
  /** マスタのクリエイターが未対応（押せない理由を出す。プラン未選択だけのときは各カードが案内する） */
  missingCreator?: boolean;
  onConfirmAll: () => void;
  /** inline = PC（カードの下） / fixed = SP（スクロール領域の下端に固定。sticky） */
  variant?: 'inline' | 'fixed';
}

/** 「この支払先をすべて確定」の帯。実行中は進捗バーと「k / n 件を確定」を出し、押せなくする */
export const ConfirmAllBar = memo(function ConfirmAllBar({
  total,
  progress,
  canConfirmAll,
  missingCreator = false,
  onConfirmAll,
  variant = 'inline'
}: Props) {
  if (total === 0 && progress === null) return null;
  const shown = progress ?? { done: 0, total };
  const percent = taskProgressPercent(shown.done, shown.total) ?? 0;

  return (
    <div
      data-testid='confirm-all-bar'
      className={cn(
        'flex items-center gap-3 rounded-xl border border-border bg-card p-3',
        variant === 'fixed' &&
          'sticky bottom-0 rounded-none border-x-0 border-b-0 bg-background pb-[max(0.75rem,env(safe-area-inset-bottom))]'
      )}
    >
      <div className='flex min-w-0 flex-1 flex-col gap-1.5'>
        <span className='text-sm tabular-nums'>
          {shown.done} / {shown.total} 件を確定
        </span>
        {missingCreator && <span className='text-xs text-warning'>{MISSING_CREATOR_HINT}</span>}
        {progress !== null && (
          <div
            role='progressbar'
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className='h-1.5 overflow-hidden rounded-full bg-muted'
          >
            <div
              className='h-full rounded-full bg-primary transition-[width] duration-300'
              style={{ width: `${percent}%` }}
            />
          </div>
        )}
      </div>
      <Button
        type='button'
        size='sm'
        disabled={!canConfirmAll || progress !== null}
        onClick={onConfirmAll}
      >
        この支払先をすべて確定
      </Button>
    </div>
  );
});
