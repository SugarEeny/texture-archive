/**
 * 責務: ギャラリー「属性」タブの一括適用ツールバー右側に置く進捗表示
 * 利用元: ViewerAttributeBulkToolbar
 * 依存: hooks/viewer/usePageAttributeBulkApply の BulkApplyProgress（型のみ）
 * 注意: idle のときは何も描かない。バーの見た目は BackgroundTaskPopover/TaskProgress.tsx が前例
 *       （h-1 の bg-muted トラック + bg-primary の充填）。デザイン出典: 画面 A 承認案 A-1。
 *       220px は PC 専用、SP は全幅（祖先 ViewerAttributeListBody の @container 前提）。
 */
import { Button } from '../../ui/button';
import type { BulkApplyProgress } from '../../../hooks/viewer/usePageAttributeBulkApply';

interface Props {
  progress: BulkApplyProgress;
  onRetry: () => void;
}

export function ViewerAttributeProgressBlock({ progress, onRetry }: Props) {
  if (progress.status === 'idle') return null;

  if (progress.status === 'running') {
    const percent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
    return (
      <div
        data-testid='attribute-progress'
        className='flex w-[220px] flex-col gap-2 @max-3xl:w-full'
      >
        <div className='flex justify-between text-xs text-muted-foreground'>
          <span>適用中</span>
          <span className='tabular-nums'>
            {progress.done} / {progress.total}
          </span>
        </div>
        <div className='h-1 overflow-hidden rounded-full bg-muted'>
          <div className='h-full rounded-full bg-primary' style={{ width: `${percent}%` }} />
        </div>
      </div>
    );
  }

  if (progress.failedPages.length === 0) {
    return <span className='text-sm'>{progress.total} ページに適用しました</span>;
  }

  return (
    <div className='flex flex-col gap-1'>
      <div className='flex items-center gap-2'>
        <span className='text-xs text-destructive'>
          {progress.failedPages.length} ページが失敗しました
        </span>
        <Button type='button' variant='outline' size='sm' onClick={onRetry}>
          再試行
        </Button>
      </div>
      <span className='text-xs text-muted-foreground'>再読み込みで元に戻ります</span>
    </div>
  );
}
