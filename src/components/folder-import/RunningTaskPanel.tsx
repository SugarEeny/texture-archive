import type { ReactNode } from 'react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { Button } from '@/components/ui/button';
import type { TaskSnapshot } from '@/types/backgroundTasks';
import { formatEtaLabel, taskProgressPercent } from '@/utils/backgroundTaskLabel';
import { Eyebrow } from './Eyebrow';

interface Props {
  task: TaskSnapshot;
  /** ここまでの結果（失敗の数など） */
  status: ReactNode;
  /** 閉じても続くことなどの説明 */
  note: string;
  cancelLabel: string;
  onCancel: () => void;
}

/** 長い処理の実行中。件数・残り時間・いま何をしているか・直近の結果 */
export function RunningTaskPanel({ task, status, note, cancelLabel, onCancel }: Props) {
  const { done, total, etaMs, detail, recent } = task;
  return (
    <div className='flex flex-col gap-4'>
      <Eyebrow>実行中</Eyebrow>
      <div className='flex flex-wrap items-baseline gap-2'>
        <span className='text-xl font-bold tabular-nums'>{done.toLocaleString()}</span>
        <span className='text-sm tabular-nums text-muted-foreground'>
          / {total.toLocaleString()} 件
        </span>
        <span className='ml-auto text-xs font-medium tabular-nums text-muted-foreground'>
          {formatEtaLabel(etaMs)}
        </span>
      </div>
      <div className='h-1.5 overflow-hidden rounded-full bg-muted'>
        <div
          className='h-full rounded-full bg-primary transition-[width] duration-300'
          style={{ width: `${taskProgressPercent(done, total) ?? 0}%` }}
        />
      </div>
      {/* 上の数は作品の単位。大きな作品の間は、この行だけが動く */}
      <div className='flex items-center gap-2 text-xs font-medium text-muted-foreground'>
        <BrandSpinner size={16} />
        <span className='min-w-0 flex-1 break-words tabular-nums'>
          {detail ?? '準備しています'}
        </span>
      </div>
      <div className='flex items-center gap-3'>
        <p className='min-w-0 flex-1 truncate text-xs font-medium tabular-nums'>{status}</p>
        <Button type='button' variant='outline' size='sm' onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
      <p className='text-xs font-medium text-muted-foreground'>{note}</p>
      {recent.length > 0 && (
        <div className='flex flex-col gap-2'>
          <Eyebrow>直近</Eyebrow>
          <ul>
            {recent.map((row, index) => (
              <li
                key={`${index}:${row.title}`}
                className='flex h-11 items-center gap-3 border-b border-border'
              >
                <span className='min-w-0 flex-1 truncate text-sm font-semibold'>{row.title}</span>
                <span className='text-xs font-medium text-muted-foreground max-sm:max-w-1/2 max-sm:truncate sm:shrink-0'>
                  {row.detail}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
