import { Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CheckCard } from '../common/CheckCard';
import { useDiffGroupScan } from '@/hooks/bulkTasks/useDiffGroupScan';
import { BulkTaskCard } from './BulkTaskCard';
import { BulkTaskRunningFooter } from './BulkTaskRunningFooter';
import type { BulkTaskMeta } from './bulkTaskRegistry';

/**
 * 差分グループの一括走査。
 *
 * 進捗そのものはヘッダーのバックグラウンドタスクが持つ（`useDiffGroupScan` 参照）。
 * ここは対象の選び方・開始・中断・直近の結果だけを持つ。見出し（題名・アイコン・説明）は
 * `bulkTaskRegistry.tsx` から props で受け、`BulkTaskCard` に任せる（`ComicInfoBulkTaskPanel`
 * と同じ構造）。
 */
export function DiffGroupBulkTaskPanel({ label, icon, description }: BulkTaskMeta) {
  const s = useDiffGroupScan();

  const badge = s.running
    ? { label: '実行中', active: true }
    : s.status !== null
      ? { label: `未計算 ${s.status.pending} 件` }
      : undefined;

  const footer = s.running ? (
    <BulkTaskRunningFooter
      label='スキャンしています'
      done={s.done}
      total={s.total}
      detail={s.detail}
      onCancel={s.cancel}
      busy={s.busy}
    />
  ) : (
    <div className='flex items-center justify-between gap-4'>
      <div>{s.task !== null && s.task.status !== 'running' && <RecentResult task={s.task} />}</div>
      <div className='flex flex-wrap items-center justify-end gap-2'>
        {s.message !== null && <span className='text-xs text-muted-foreground'>{s.message}</span>}
        {s.error !== null && <span className='text-xs text-destructive'>{s.error}</span>}
        <Button disabled={!s.canStart} onClick={s.start}>
          スキャンを始める
        </Button>
      </div>
    </div>
  );

  return (
    <BulkTaskCard icon={icon} title={label} description={description} badge={badge} footer={footer}>
      {s.status !== null && (
        <p className='text-sm'>
          未計算 <strong>{s.status.pending}</strong> 件（手動修正済み {s.status.edited} 件 / 合計{' '}
          {s.status.total} 件）
        </p>
      )}

      <CheckCard
        id='diff-group-scan-include-edited'
        label='手動修正済みの家族も含める'
        note='自動計算で上書きされます。'
        checked={s.includeEdited}
        onCheckedChange={s.setIncludeEdited}
        className='border-warning'
      />

      <p className='flex items-center gap-2 text-xs text-muted-foreground'>
        <Info size={14} className='shrink-0' aria-hidden />
        候補の無いページは読まないので、漫画の多いライブラリでも短時間で終わります。
      </p>
    </BulkTaskCard>
  );
}

/** 終わっている（running でない）タスクの直近の結果。`ComicInfoBulkResult` と同じ形 */
function RecentResult({
  task
}: {
  task: NonNullable<ReturnType<typeof useDiffGroupScan>['task']>;
}) {
  const countersText = task.counters.map((c) => `${c.label} ${c.count}`).join(' / ');

  return (
    <div className='space-y-1.5'>
      <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        直近の実行
      </p>
      {task.summary !== null && <p className='text-sm'>{task.summary}</p>}
      {task.counters.length > 0 && <p className='text-xs text-muted-foreground'>{countersText}</p>}
      {task.failureCount > 0 && (
        <p className='text-xs text-destructive'>
          失敗 {task.failureCount} 件（理由はヘッダーのバックグラウンドタスクで確認できます）
        </p>
      )}
    </div>
  );
}
