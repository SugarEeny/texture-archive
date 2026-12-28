import { Link } from 'react-router-dom';
import type { UploadJob } from '../contexts/UploadQueueContext';
import type { FileSlot } from '../utils/fileUtils';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { cn } from '@/lib/utils';
import { JobRow } from './UploadQueuePopover/JobRow';
import { AwaitingResumeRow } from './UploadQueuePopover/AwaitingResumeRow';
import { sortJobsForDisplay } from './UploadQueuePopover/sortJobsForDisplay';
import type { UploadBadgeTone } from '../hooks/useUploadQueueState';

/** 色は意味色トークンで塗る（docs/design_system.md §1.4）。BackgroundTaskPopover と同じ対応 */
const BADGE_CLASS: Record<UploadBadgeTone, string> = {
  progress: 'bg-primary',
  warning: 'bg-warning',
  danger: 'bg-destructive'
};

function UploadSvgIcon() {
  return (
    <svg
      width={22}
      height={22}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='2'
      strokeLinecap='round'
      strokeLinejoin='round'
    >
      <polyline points='16 16 12 12 8 16' />
      <line x1='12' y1='12' x2='12' y2='21' />
      <path d='M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3' />
    </svg>
  );
}

interface PopoverHandlers {
  retryJob: (id: string) => void;
  dismissJob: (id: string) => void;
  attachFilesToJob: (id: string, slots: FileSlot[]) => void;
  pauseJob: (id: string) => void;
  resumeJob: (id: string) => void;
  handleCancel: (job: UploadJob) => void;
}

interface UploadQueuePopoverProps {
  jobs: UploadJob[];
  handlers: PopoverHandlers;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  badgeTone: UploadBadgeTone | null;
}

export function UploadQueuePopover({
  jobs,
  handlers,
  isOpen,
  onOpenChange,
  badgeTone
}: UploadQueuePopoverProps) {
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          className='relative p-2 rounded-full flex items-center justify-center text-muted-foreground hover:bg-accent transition-colors cursor-pointer'
          aria-label='アップロードキュー'
        >
          <UploadSvgIcon />
          {badgeTone && (
            <span
              className={cn(
                'absolute top-1 right-1 w-2.5 h-2.5 rounded-full border-2 border-background',
                BADGE_CLASS[badgeTone]
              )}
              data-testid='badge'
              data-tone={badgeTone}
            />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className='w-80 p-0 z-1001' align='end'>
        <div className='flex items-center justify-between px-4 py-3 border-b border-border'>
          <span className='text-sm font-semibold'>アップロード</span>
          {/* ヘッダーに残る部品なので、移った先でポップオーバーが開いたままにならないよう閉じる */}
          <Link
            to='/uploads'
            onClick={() => onOpenChange(false)}
            className='text-xs text-primary hover:underline'
          >
            すべて見る
          </Link>
        </div>
        {jobs.length === 0 ? (
          <p className='px-4 py-4 text-sm text-muted-foreground text-center'>
            転送中のファイルはありません
          </p>
        ) : (
          <ul className='list-none m-0 p-0 max-h-[360px] overflow-y-auto' role='list'>
            {sortJobsForDisplay(jobs).map((job) =>
              job.status === 'awaiting_resume' ? (
                <AwaitingResumeRow
                  key={job.id}
                  job={job}
                  onDismiss={() => handlers.dismissJob(job.id)}
                  onAttach={(slots) => handlers.attachFilesToJob(job.id, slots)}
                />
              ) : (
                <JobRow
                  key={job.id}
                  job={job}
                  onRetry={() => handlers.retryJob(job.id)}
                  onDismiss={() => handlers.dismissJob(job.id)}
                  onPause={() => handlers.pauseJob(job.id)}
                  onResume={() => handlers.resumeJob(job.id)}
                  onCancel={() => handlers.handleCancel(job)}
                />
              )
            )}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
