import { Button } from '../ui/button';
import { TaskProgress } from './TaskProgress';
import { taskStatusLabel } from '../../utils/backgroundTaskLabel';
import type { TaskSnapshot } from '../../types/backgroundTasks';

interface Props {
  task: TaskSnapshot;
  busy: boolean;
  onCancel: () => void;
  onDismiss: () => void;
}

/**
 * タスク 1 件。走行中は進捗と中断、終わっていれば結果と破棄。
 *
 * **終わっても自動では消えない。** 25 分級の処理を放置したあとに結果へ気づけないと、
 * 失敗した作品を追えないまま終わる。
 */
export function TaskRow({ task, busy, onCancel, onDismiss }: Props) {
  const running = task.status === 'running';
  const hiddenFailures = task.failureCount - task.failures.length;

  return (
    <li className='border-b border-border px-4 py-3 last:border-b-0'>
      <div className='flex items-start justify-between gap-2'>
        <div className='min-w-0'>
          <p className='truncate text-sm font-medium'>{task.label}</p>
          <p className='text-xs text-muted-foreground'>{taskStatusLabel(task.status)}</p>
        </div>
        {running ? (
          <Button variant='outline' size='sm' disabled={busy} onClick={onCancel}>
            中断
          </Button>
        ) : (
          <Button
            variant='ghost'
            size='sm'
            disabled={busy}
            onClick={onDismiss}
            aria-label={`${task.label}の結果を閉じる`}
          >
            ×
          </Button>
        )}
      </div>

      {running ? (
        <TaskProgress task={task} />
      ) : (
        task.summary !== null && (
          <p className='mt-1 text-xs text-muted-foreground'>{task.summary}</p>
        )
      )}

      {task.failures.length > 0 && (
        <details className='mt-2'>
          <summary className='cursor-pointer text-xs text-destructive'>
            失敗した作品 {task.failureCount} 件
          </summary>
          <ul className='mt-1 list-none space-y-0.5 p-0 text-xs text-muted-foreground'>
            {task.failures.map((f) => (
              <li key={`${f.title}:${f.reason}`} className='flex justify-between gap-2'>
                <span className='truncate'>{f.title}</span>
                <span className='shrink-0'>{f.reason}</span>
              </li>
            ))}
            {/* 上限で切った分を黙って隠さない */}
            {hiddenFailures > 0 && <li>ほか {hiddenFailures} 件</li>}
          </ul>
        </details>
      )}
    </li>
  );
}
