import { Button } from '@/components/ui/button';
import { formatEtaLabel, taskProgressPercent } from '@/utils/backgroundTaskLabel';
import type { TaskSnapshot } from '@/types/backgroundTasks';

interface Props {
  /** 開始直後、まだ次のポーリングが届いていない間は null（0件のプレースホルダーで描く） */
  task: TaskSnapshot | null;
  settingsLabel: string;
  onCancel: () => void;
}

const COUNTER_KEYS: { key: string; label: string }[] = [
  { key: 'applied', label: '適用' },
  { key: 'skipped', label: 'スキップ' },
  { key: 'failed', label: '失敗' }
];

/**
 * 一括反映の実行中パネル。`useApplyTask` が running の間、ページの左右2列の代わりに出す。
 */
export function ApplyRunningPanel({ task, settingsLabel, onCancel }: Props) {
  const done = task?.done ?? 0;
  const total = task?.total ?? 0;
  const percent = taskProgressPercent(done, total) ?? 0;
  const eta = task ? formatEtaLabel(task.etaMs) : null;

  const counters = task?.counters ?? [];
  const countOf = (key: string) => counters.find((c) => c.key === key)?.count ?? 0;
  const recent = task?.recent ?? [];

  return (
    <div className='space-y-4'>
      <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        実行中
      </p>

      <div className='flex items-baseline justify-between'>
        <p className='flex items-baseline gap-1'>
          <span className='text-xl font-bold tabular-nums'>{done}</span>
          <span className='text-sm text-muted-foreground'>/ {total} 件</span>
        </p>
        <p className='text-xs font-medium tabular-nums text-muted-foreground'>
          {eta !== null && `${eta} · `}1 件ずつ保存しています
        </p>
      </div>

      <div className='h-1.5 overflow-hidden rounded-full bg-muted'>
        <div
          className='h-full rounded-full bg-primary transition-[width] duration-300'
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className='flex items-center gap-3'>
        {COUNTER_KEYS.map(({ key, label }) => (
          <span
            key={key}
            className='inline-flex h-5.5 items-center rounded-full bg-muted px-2 text-[11px] font-medium text-muted-foreground'
          >
            {label} {countOf(key)}
          </span>
        ))}
        <Button type='button' variant='outline' size='sm' className='ml-auto' onClick={onCancel}>
          中断
        </Button>
      </div>

      <p className='text-xs text-muted-foreground'>{settingsLabel}</p>

      <div className='space-y-2'>
        <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
          直近
        </p>
        <div className='rounded-xl border border-border'>
          {recent.map((r) => (
            <div
              key={`${r.title}:${r.detail}`}
              className='flex flex-col gap-1 border-b border-border p-3 last:border-b-0'
            >
              <p className='text-sm font-semibold'>{r.title}</p>
              <p className='text-xs text-muted-foreground'>{r.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
