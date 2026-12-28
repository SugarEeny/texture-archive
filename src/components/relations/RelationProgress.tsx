import { cn } from '@/lib/utils';
import { relatedProgressLabel } from '../../utils/relatedWorks';

interface Props {
  percent: number;
  isCompleted: boolean;
}

/**
 * 行の中の短い進捗。サムネ上の ContentProgressBar は絵に重ねる固定色の操作子なので使わない
 * （色の規則は左レールの進捗と同じ: 進行中 = primary / 完了 = foreground）
 */
export function RelationProgress({ percent, isCompleted }: Props) {
  const label = relatedProgressLabel({ progressPercent: percent, isCompleted });
  return (
    <span className='flex shrink-0 items-center gap-2'>
      <span
        role='progressbar'
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className='h-1 w-12 overflow-hidden rounded-full bg-muted'
      >
        <span
          className={cn('block h-full', isCompleted ? 'bg-foreground' : 'bg-primary')}
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className='tabular-nums'>{label}</span>
    </span>
  );
}
