import { Ban } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { taskProgressPercent } from '@/utils/backgroundTaskLabel';

interface Props {
  /** 「書き込んでいます」等、タスクごとの動詞 */
  label: string;
  done: number;
  total: number;
  detail: string | null;
  onCancel: () => void;
  /** 中断リクエスト自体の送信中。二重送信を防ぐため「中断」を disabled にする */
  busy?: boolean;
}

/**
 * 一括処理カードの走行中フッター（タスク非依存）。件数・進捗バー・中断ボタンだけを持ち、
 * どの一括処理でも同じ形で使う（`ComicInfoBulkTaskPanel` が前例）。
 *
 * 中断してもここでは何も変わらない — ポーリング中のヘッダーのバックグラウンドタスクが
 * 状態を持っており、走行中でなくなれば呼び出し側が自然とこのフッターを描かなくなる。
 */
export function BulkTaskRunningFooter({ label, done, total, detail, onCancel, busy }: Props) {
  const percent = taskProgressPercent(done, total) ?? 0;

  return (
    <div className='flex flex-col gap-2'>
      <div className='flex items-center justify-between'>
        <p className='text-sm'>
          {label}{' '}
          <span className='tabular-nums text-muted-foreground'>
            {done} / {total}
          </span>
        </p>
        <Button variant='outline' size='sm' onClick={onCancel} disabled={busy}>
          <Ban size={16} />
          中断
        </Button>
      </div>
      <div className='h-1 overflow-hidden rounded-full bg-muted'>
        <div
          className='h-full rounded-full bg-primary transition-[width] duration-300'
          style={{ width: `${percent}%` }}
          data-testid='bulk-task-running-footer-bar'
        />
      </div>
      <p className='text-xs text-muted-foreground'>
        {detail !== null && `${detail} · `}
        進捗と中断はヘッダーのバックグラウンドタスクからもできます。この画面を離れても続きます。
      </p>
    </div>
  );
}
