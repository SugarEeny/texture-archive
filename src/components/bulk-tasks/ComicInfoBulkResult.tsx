import type { TaskSnapshot, TaskStatus } from '@/types/backgroundTasks';

interface Props {
  /** 終わっている（running でない）タスクの直近の結果 */
  task: TaskSnapshot;
}

/** summary が無い時のみ使う（通常は registry が必ず summary を立てるため保険） */
const STATUS_FALLBACK: Partial<Record<TaskStatus, string>> = {
  running: '実行しています',
  succeeded: '完了しました',
  failed: '失敗しました',
  canceled: '中断しました'
};

/**
 * ComicInfo 一括書き込みの直近の実行結果。
 *
 * `failed` は「連続失敗で走査そのものを諦めた」ケース（`runComicInfoBulkWrite` の
 * `CONSECUTIVE_WRITE_FAILURE_LIMIT`）なので、summary（中止の理由）を警告の枠で目立たせる。
 * 1 件ずつの失敗はここでは列挙しない（`failureCount` の件数だけ示し、詳細は
 * ヘッダーのバックグラウンドタスクに任せる）。
 */
export function ComicInfoBulkResult({ task }: Props) {
  const summary = task.summary ?? STATUS_FALLBACK[task.status] ?? null;
  const countersText = task.counters.map((c) => `${c.label} ${c.count}`).join(' / ');

  return (
    <div className='space-y-1.5'>
      <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        直近の実行
      </p>
      {summary !== null &&
        (task.status === 'failed' ? (
          <p className='rounded-lg border border-warning px-3 py-2 text-xs text-warning'>
            {summary}
          </p>
        ) : (
          <p className='text-sm'>{summary}</p>
        ))}
      {task.counters.length > 0 && <p className='text-xs text-muted-foreground'>{countersText}</p>}
      {task.failureCount > 0 && (
        <p className='text-xs text-destructive'>
          失敗 {task.failureCount} 件（理由はヘッダーのバックグラウンドタスクで確認できます）
        </p>
      )}
    </div>
  );
}
