import type { UploadJob } from '../../contexts/UploadQueueContext';
import { Button } from '../ui/button';
import { buildJobLabel, isDeterminate } from '../../utils/uploadJobLabel';

export function JobRow({
  job,
  onRetry,
  onDismiss,
  onPause,
  onResume,
  onCancel
}: {
  job: UploadJob;
  onRetry: () => void;
  onDismiss: () => void;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}) {
  const label = buildJobLabel({
    status: job.status,
    progress: job.progress,
    finalizeProgress: job.finalizeProgress
  });
  const det = isDeterminate({
    status: job.status,
    progress: job.progress,
    finalizeProgress: job.finalizeProgress
  });
  const hashProgress =
    det && job.finalizeProgress?.done != null && job.finalizeProgress?.total != null
      ? Math.round((job.finalizeProgress.done / job.finalizeProgress.total) * 100)
      : null;

  return (
    <li className='px-4 py-3 border-b border-border last:border-b-0'>
      <div className='text-sm font-medium truncate mb-1'>{job.contentTitle}</div>
      <div className='text-xs text-muted-foreground mb-1.5'>{label}</div>
      {job.status === 'uploading' && (
        <div className='flex items-center gap-2 mb-1'>
          <div className='flex-1 h-1 bg-muted rounded-full overflow-hidden'>
            <div
              className='h-full bg-primary rounded-full transition-[width] duration-300'
              style={{ width: `${job.progress}%` }}
            />
          </div>
          <span className='text-xs text-muted-foreground min-w-8 text-right'>{job.progress}%</span>
        </div>
      )}
      {job.status === 'finalizing' && (
        <div className='flex items-center gap-2 mb-1'>
          {det && hashProgress !== null ? (
            <>
              <div className='flex-1 h-1 bg-muted rounded-full overflow-hidden'>
                <div
                  className='h-full bg-primary rounded-full transition-[width] duration-300'
                  style={{ width: `${hashProgress}%` }}
                />
              </div>
              <span className='text-xs text-muted-foreground min-w-8 text-right'>
                {hashProgress}%
              </span>
            </>
          ) : (
            <div className='flex-1 h-1 bg-muted rounded-full overflow-hidden'>
              <div className='h-full bg-primary/60 rounded-full animate-pulse' />
            </div>
          )}
        </div>
      )}
      {job.status === 'failed' && job.error && (
        <div className='text-xs text-destructive mb-1.5'>{job.error}</div>
      )}
      <div className='flex gap-2 justify-end mt-2'>
        {job.status === 'uploading' && (
          <>
            <Button variant='outline' size='sm' className='h-7 text-xs px-3' onClick={onPause}>
              一時停止
            </Button>
            <Button variant='outline' size='sm' className='h-7 text-xs px-3' onClick={onCancel}>
              キャンセル
            </Button>
          </>
        )}
        {job.status === 'paused' && (
          <>
            <Button variant='outline' size='sm' className='h-7 text-xs px-3' onClick={onResume}>
              再開
            </Button>
            <Button variant='outline' size='sm' className='h-7 text-xs px-3' onClick={onCancel}>
              キャンセル
            </Button>
          </>
        )}
        {job.status === 'failed' && (
          <Button
            variant='outline'
            size='sm'
            className='h-7 text-xs px-3'
            onClick={onRetry}
            aria-label='再開'
          >
            再開
          </Button>
        )}
        {job.status === 'failed' && (
          <Button
            variant='outline'
            size='sm'
            className='h-7 text-xs px-3'
            onClick={onDismiss}
            aria-label='削除'
          >
            削除
          </Button>
        )}
      </div>
    </li>
  );
}
