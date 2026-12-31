import type { TaskSnapshot } from '@/types/backgroundTasks';
import { RunningTaskPanel } from '../RunningTaskPanel';

interface Props {
  task: TaskSnapshot;
  onCancel: () => void;
}

/** 元ファイルを確かめて消しているところ */
export function CleanupRunningPanel({ task, onCancel }: Props) {
  const counterOf = (key: string) => task.counters.find((counter) => counter.key === key);
  const deleted = counterOf('deleted');
  const kept = counterOf('kept');
  return (
    <RunningTaskPanel
      task={task}
      status={
        <>
          {deleted && `${deleted.label} ${deleted.count.toLocaleString()} 件`}
          {kept && (
            <span className='ml-3 text-destructive first:ml-0'>
              {kept.label} {kept.count.toLocaleString()} 件
            </span>
          )}
        </>
      }
      note='画面を閉じても続きます。止めても、まだ消していない元ファイルはそのまま残り、後から続きを行えます'
      cancelLabel='止める'
      onCancel={onCancel}
    />
  );
}
