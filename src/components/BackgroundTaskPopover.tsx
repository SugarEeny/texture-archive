import { Activity } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { TaskRow } from './BackgroundTaskPopover/TaskRow';
import {
  backgroundTaskBadgeTone,
  taskProgressPercent,
  type TaskBadgeTone
} from '../utils/backgroundTaskLabel';
import type { TaskSnapshot } from '../types/backgroundTasks';

interface Props {
  tasks: TaskSnapshot[];
  busy: boolean;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onCancel: (id: string) => void;
  onDismiss: (id: string) => void;
}

const BADGE_CLASS: Record<TaskBadgeTone, string> = {
  progress: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive'
};

/**
 * サーバ側で走っている作業の一覧。
 *
 * **アップロードキューとは別のアイコンにする。** あちらは「このブラウザの転送」で、
 * こちらは「サーバ全体の作業」。混ぜると、他人のアップロードは出ないのに
 * 走査は出る理由が説明できなくなる。
 */
export function BackgroundTaskPopover({
  tasks,
  busy,
  isOpen,
  onOpenChange,
  onCancel,
  onDismiss
}: Props) {
  const badge = backgroundTaskBadgeTone(tasks);
  const running = tasks.find((t) => t.status === 'running');
  const percent = running === undefined ? null : taskProgressPercent(running.done, running.total);

  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          className='relative flex cursor-pointer items-center gap-1 rounded-full p-2 text-muted-foreground transition-colors hover:bg-accent'
          aria-label='バックグラウンドタスク'
        >
          <Activity size={20} />
          {/* 25 分級の作業なので、開かなくても進み具合が分かるようにする */}
          {percent !== null && <span className='text-xs tabular-nums'>{percent}%</span>}
          {badge !== null && (
            <span
              className={cn(
                'absolute top-1 right-1 h-2.5 w-2.5 rounded-full border-2 border-background',
                BADGE_CLASS[badge]
              )}
              data-testid='background-task-badge'
              data-tone={badge}
            />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className='z-1001 w-80 p-0' align='end'>
        <div className='border-b border-border px-4 py-3 text-sm font-semibold'>
          バックグラウンドタスク
        </div>
        {tasks.length === 0 ? (
          <p className='px-4 py-4 text-center text-sm text-muted-foreground'>
            実行中の作業はありません
          </p>
        ) : (
          <ul className='m-0 max-h-[360px] list-none overflow-y-auto p-0' role='list'>
            {tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                busy={busy}
                onCancel={() => onCancel(task.id)}
                onDismiss={() => onDismiss(task.id)}
              />
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
