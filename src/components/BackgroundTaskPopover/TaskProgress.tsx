import { Check } from 'lucide-react';
import { formatEtaLabel, taskProgressPercent } from '../../utils/backgroundTaskLabel';
import type { TaskSnapshot } from '../../types/backgroundTasks';

/**
 * 走行中の進捗表示。バー 1 本＋種別ごとの内訳。
 *
 * **1 本のバーだけにしない。** 指紋の走査は種別で 1 件あたりのコストが 150 倍違い、
 * 合計だけだと進み方が途中で激変して「止まった」ように見える。
 */
export function TaskProgress({ task }: { task: TaskSnapshot }) {
  const percent = taskProgressPercent(task.done, task.total);
  const eta = formatEtaLabel(task.etaMs);

  return (
    <div className='mt-1.5 space-y-1.5'>
      <div className='flex items-center gap-2'>
        <div className='h-1 flex-1 overflow-hidden rounded-full bg-muted'>
          <div
            className='h-full rounded-full bg-primary transition-[width] duration-300'
            style={{ width: `${percent ?? 0}%` }}
            data-testid='task-progress-bar'
          />
        </div>
        <span className='min-w-16 text-right text-xs text-muted-foreground'>
          {task.done} / {task.total}
        </span>
      </div>

      {(eta !== null || task.detail !== null) && (
        <p className='truncate text-xs text-muted-foreground'>
          {task.detail !== null && <span className='mr-2'>{task.detail}</span>}
          {eta !== null && <span>{eta}</span>}
        </p>
      )}

      {task.steps.length > 1 && (
        <ul className='list-none space-y-0.5 p-0 text-xs text-muted-foreground'>
          {task.steps.map((step) => (
            <li key={step.key} className='flex justify-between gap-2'>
              <span className='truncate'>{step.label}</span>
              <span className='flex shrink-0 items-center gap-1 tabular-nums'>
                {step.done} / {step.total}
                {step.done >= step.total && step.total > 0 && <Check size={14} aria-label='完了' />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
