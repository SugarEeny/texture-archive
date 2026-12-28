import { cn } from '../../lib/utils';
import type { ProgressTone, ProgressView } from '../../utils/uploadTasks/taskProgressView';

const TEXT_TONE: Record<ProgressTone, string> = {
  primary: 'text-primary',
  muted: 'text-muted-foreground',
  destructive: 'text-destructive',
  warning: 'text-warning'
};

const FILL_TONE: Record<ProgressTone, string> = {
  primary: 'bg-primary',
  muted: 'bg-muted-foreground',
  destructive: 'bg-destructive',
  warning: 'bg-warning'
};

/**
 * 進捗バー（幅 200）+ 状態ラベル（幅 80）+ 仕上げ中の工程。
 * SP（コンテナが狭い）ではバーが残りの幅いっぱいに伸びる。割合が出せない状態でバーを出すのは
 * 仕上げ中（工程があるのに割合が無い）だけで、そのときは脈動させる。
 */
export function TaskProgressCell({ view }: { view: ProgressView }) {
  const { label, tone, progress, stepText } = view;
  const showIndeterminate = progress === null && tone === 'primary';
  return (
    <div className='flex min-w-0 items-center gap-3'>
      {progress !== null && (
        <div
          role='progressbar'
          aria-label={label}
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          className='h-1 w-[200px] overflow-hidden rounded-full bg-muted @max-2xl:w-auto @max-2xl:flex-1'
        >
          <div
            className={cn('h-full rounded-full transition-[width] duration-300', FILL_TONE[tone])}
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
      {showIndeterminate && (
        <div className='h-1 w-[200px] overflow-hidden rounded-full bg-muted @max-2xl:w-auto @max-2xl:flex-1'>
          <div className='h-full w-full animate-pulse rounded-full bg-primary/60' />
        </div>
      )}
      <span
        className={cn('w-20 shrink-0 text-xs font-medium tabular-nums', TEXT_TONE[tone])}
        data-testid='task-status-label'
      >
        {label}
        {progress !== null && tone === 'primary' ? ` ${progress}%` : ''}
      </span>
      {stepText && <span className='truncate text-xs text-muted-foreground'>{stepText}</span>}
    </div>
  );
}
