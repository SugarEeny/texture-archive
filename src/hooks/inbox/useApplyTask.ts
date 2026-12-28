import { useBackgroundTasks } from '../../contexts/BackgroundTaskContext';
import { APPLY_TASK_ID } from '../../services/api/inboxApplyApi';
import type { TaskSnapshot, TaskStatus } from '../../types/backgroundTasks';

export type ApplyTaskStatus = 'idle' | 'running' | 'done' | 'failed' | 'cancelled';

const STATUS_MAP: Record<TaskStatus, ApplyTaskStatus> = {
  running: 'running',
  succeeded: 'done',
  failed: 'failed',
  canceled: 'cancelled'
};

export interface UseApplyTaskResult {
  task: TaskSnapshot | null;
  status: ApplyTaskStatus;
  cancel: () => Promise<void>;
}

/**
 * 一括反映タスクの snapshot。**独自にポーリングしない** —— `useBackgroundTasks`
 * （`BackgroundTaskProvider`）が既に「走行中のものがある間だけ間隔を空けて取得する」
 * ポーリングを持っているので、ここでは配列から自分の種類キーだけを拾う。
 *
 * 開始直後は、まだ次のポーリングが届いていないために snapshot が無い一瞬がある。
 * `startedLocally`（ページ側が適用ボタンを押した直後だけ true を渡す）が true の間は
 * `running` 扱いにして、その空白を画面に出さない。
 */
export function useApplyTask(startedLocally: boolean): UseApplyTaskResult {
  const { tasks, cancel } = useBackgroundTasks();
  const task = tasks.find((t) => t.id === APPLY_TASK_ID) ?? null;
  const status: ApplyTaskStatus = task
    ? STATUS_MAP[task.status]
    : startedLocally
      ? 'running'
      : 'idle';

  return { task, status, cancel: () => cancel(APPLY_TASK_ID) };
}
