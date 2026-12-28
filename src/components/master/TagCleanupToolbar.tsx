import { Button } from '@/components/ui/button';
import { MAX_OPS_PER_REQUEST } from '@/pages/MasterTagCleanupPage/tagCleanupPlan';

interface Props {
  /** 絞り込み後に画面に出ている行数 */
  visibleCount: number;
  selectedCount: number;
  /** 選択行の usageCount の合計（行ごとに件数 API は撃たない） */
  usageTotal: number;
  /** usageTotal のうちゴミ箱の作品への付与。1 以上なら内数を添える */
  trashedTotal: number;
  allSelected: boolean;
  /** 1リクエストの上限を超えている */
  overLimit: boolean;
  canApply: boolean;
  busy: boolean;
  onToggleAll: () => void;
  onRun: () => void;
}

/** 棚卸しの一括操作バー。選択の全切り替えと、実行前の影響量をここで見せる */
export function TagCleanupToolbar({
  visibleCount,
  selectedCount,
  usageTotal,
  trashedTotal,
  allSelected,
  overLimit,
  canApply,
  busy,
  onToggleAll,
  onRun
}: Props) {
  return (
    <div className='flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-card px-3 py-2'>
      <Button variant='outline' size='sm' disabled={busy} onClick={onToggleAll}>
        {allSelected ? '全解除' : '全選択'}
      </Button>
      <p data-testid='tag-cleanup-summary' className='text-xs text-muted-foreground'>
        <span>
          選択 {selectedCount} / {visibleCount} 件
        </span>
        <span className='ml-3'>
          影響する作品の付与: 合計 {usageTotal} 件
          {trashedTotal > 0 && `（うちゴミ箱 ${trashedTotal}件）`}
        </span>
      </p>
      {overLimit && (
        <p role='alert' className='text-xs text-destructive'>
          一度に実行できるのは {MAX_OPS_PER_REQUEST} 件までです
        </p>
      )}
      <Button
        variant='destructive'
        size='sm'
        className='ml-auto'
        disabled={!canApply}
        onClick={onRun}
      >
        選択した行を実行
      </Button>
    </div>
  );
}
