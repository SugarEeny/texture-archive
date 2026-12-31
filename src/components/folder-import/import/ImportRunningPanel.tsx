import type { TaskSnapshot } from '@/types/backgroundTasks';
import { RunningTaskPanel } from '../RunningTaskPanel';

interface Props {
  task: TaskSnapshot;
  onCancel: () => void;
}

/** 取り込みの実行中。閉じても続き、中止しても後から再開できる */
export function ImportRunningPanel({ task, onCancel }: Props) {
  const { failureCount, failures } = task;
  const lastFailure = failures.at(-1);
  return (
    <RunningTaskPanel
      task={task}
      status={
        <span className='text-destructive'>
          {failureCount > 0 && `失敗 ${failureCount.toLocaleString()} 件`}
          {lastFailure && `（${lastFailure.title}: ${lastFailure.reason}）`}
        </span>
      }
      note='画面を閉じても取り込みは続きます。中止しても、取り込んだ分は残り、後から再開できます'
      cancelLabel='中止'
      onCancel={onCancel}
    />
  );
}
