import { memo } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '../../../lib/utils';
import { taskProgressPercent } from '../../../utils/backgroundTaskLabel';

interface Props {
  /** まとめて確定の対象（未確定で候補のある行）の数。0 で実行中でもなければ何も出さない */
  count: number;
  /** 「候補なし」の行の数（まとめて確定には含まれない） */
  noCandidate: number;
  /** 実行中の進捗。無ければ null */
  progress: { done: number; total: number } | null;
  onConfirmAll: () => void;
  /** inline = PC（表の上のパネル） / fixed = SP（スクロール領域の下端に固定。sticky） */
  variant?: 'inline' | 'fixed';
}

/**
 * 「候補のある N 件をまとめて確定」の帯。PC は説明文つきのパネル、SP は下端に固定して全幅のボタン。
 * 実行中は進捗バーと「k / n 件を確定」を出し、押せなくする。
 */
export const PublisherConfirmAllBar = memo(function PublisherConfirmAllBar({
  count,
  noCandidate,
  progress,
  onConfirmAll,
  variant = 'inline'
}: Props) {
  if (count === 0 && progress === null) return null;
  const fixed = variant === 'fixed';
  const percent = progress ? (taskProgressPercent(progress.done, progress.total) ?? 0) : 0;

  return (
    <div
      data-testid='publisher-confirm-all-bar'
      className={cn(
        'flex gap-3 rounded-xl border border-border bg-card p-3',
        fixed
          ? 'sticky bottom-0 flex-col rounded-none border-x-0 border-b-0 bg-background pb-[max(0.75rem,env(safe-area-inset-bottom))]'
          : 'items-center'
      )}
    >
      <div className='flex min-w-0 flex-1 flex-col gap-1.5 text-sm'>
        {progress ? (
          <span className='tabular-nums'>
            {progress.done} / {progress.total} 件を確定
          </span>
        ) : fixed ? (
          noCandidate > 0 && (
            <span className='text-xs text-muted-foreground'>
              候補なしの {noCandidate} 件は含みません
            </span>
          )
        ) : (
          <span>
            名前（本名 → 別名）で引けた {count} 件を、選ばれているパブリッシャーに結びます。
            {noCandidate > 0 && `「候補なし」の ${noCandidate} 件は含みません。`}
          </span>
        )}
        {progress && (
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
        size={fixed ? 'lg' : 'sm'}
        className={cn(fixed && 'w-full')}
        disabled={progress !== null}
        onClick={onConfirmAll}
      >
        候補のある {count} 件をまとめて確定
      </Button>
    </div>
  );
});
