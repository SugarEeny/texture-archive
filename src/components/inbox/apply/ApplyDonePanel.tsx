import { Button } from '@/components/ui/button';
import type { TaskSnapshot, TaskStatus } from '@/types/backgroundTasks';

interface Props {
  task: TaskSnapshot;
  backup: boolean;
  onReset: () => void;
}

const EYEBROW: Partial<Record<TaskStatus, string>> = {
  succeeded: '完了',
  failed: '失敗',
  canceled: '中断'
};

/** 経過時間。「約」を付けない（開始・終了の実測差そのものなので、ETA の推定とは違う） */
function formatElapsed(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)} 秒`;
  const totalMinutes = Math.round(ms / 60_000);
  if (totalMinutes < 60) return `${totalMinutes} 分`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} 時間` : `${hours} 時間 ${minutes} 分`;
}

/**
 * 一括反映の完了パネル。`useApplyTask` が done/failed/cancelled のとき、
 * ページの左右2列の代わりに出す。「スキップした N 件を見る」ボタンと
 * 「検証通過」の pill は出さない（決定済み）。
 */
export function ApplyDonePanel({ task, backup, onReset }: Props) {
  const countOf = (key: string) => task.counters.find((c) => c.key === key)?.count ?? 0;
  const applied = countOf('applied');
  const skipped = countOf('skipped');
  const failed = countOf('failed');

  const headline =
    task.status === 'canceled'
      ? `${task.done} 件で中断しました`
      : task.status === 'failed'
        ? `${task.done + 1} 件目で失敗しました`
        : `${applied + skipped} 件を反映しました`;
  const firstFailure = task.failures[0] ?? null;

  const elapsedMs =
    task.finishedAt !== null ? Date.parse(task.finishedAt) - Date.parse(task.startedAt) : null;

  const skipReasons = task.counters.filter((c) => c.key.startsWith('skip:'));

  return (
    <div className='space-y-4'>
      <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        {EYEBROW[task.status] ?? '完了'}
      </p>

      <div className='space-y-1'>
        <p className='text-xl font-bold'>{headline}</p>
        {task.status === 'failed' && firstFailure && (
          <p className='text-xs text-destructive'>{firstFailure.reason}</p>
        )}
      </div>

      {/* 完了は foreground で満杯にする（design_system 1.3: 完了を緑で塗らない） */}
      <div className='h-1.5 overflow-hidden rounded-full bg-muted'>
        <div className='h-full w-full rounded-full bg-foreground' />
      </div>

      <div className='flex items-center gap-3'>
        <span className='inline-flex h-5.5 items-center rounded-full bg-muted px-2 text-[11px] font-medium text-muted-foreground'>
          適用 {applied}
        </span>
        <span className='inline-flex h-5.5 items-center rounded-full bg-muted px-2 text-[11px] font-medium text-muted-foreground'>
          スキップ {skipped}
        </span>
        <span className='inline-flex h-5.5 items-center rounded-full bg-muted px-2 text-[11px] font-medium text-muted-foreground'>
          失敗 {failed}
        </span>
        <p className='ml-auto text-xs font-medium tabular-nums text-muted-foreground'>
          {elapsedMs !== null && `${formatElapsed(elapsedMs)} · `}
          {backup ? 'バックアップ済み' : 'バックアップなし'}
        </p>
      </div>

      <div className='flex gap-2'>
        <Button type='button' variant='outline' size='sm' onClick={onReset}>
          もう一度設定する
        </Button>
      </div>

      {skipReasons.length > 0 && (
        <div className='space-y-2'>
          <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
            スキップの理由
          </p>
          <div className='rounded-xl border border-border'>
            {skipReasons.map((c) => (
              <div
                key={c.key}
                className='flex items-baseline gap-2 border-b border-border p-3 last:border-b-0'
              >
                <span className='text-sm font-semibold'>{c.label}</span>
                <span className='text-xs tabular-nums text-muted-foreground'>{c.count} 件</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
