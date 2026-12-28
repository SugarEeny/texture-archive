import { Button } from '@/components/ui/button';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { PlanRow } from './PlanRow';
import { CHANGE_LABELS } from './planChangeLabels';
import type { PlanChange, RowPlan } from '../../../services/api/inboxApplyApi';

// 反映の明細。**集計は「読み込んだ範囲」のもの**だと必ずラベルで断る
// （全件の内訳を出すには全件の突き合わせが要り、実行と同じコストがかかる）。

/** 読み込んだ範囲の内訳。0 件の種類は出さない（並びが読めなくなる） */
function summarize(rows: RowPlan[]): { label: string; count: number }[] {
  const counts = new Map<PlanChange['key'], number>();
  for (const row of rows) {
    for (const change of row.changes) counts.set(change.key, (counts.get(change.key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([key, count]) => ({ label: CHANGE_LABELS[key], count }));
}

interface Props {
  total: number;
  rows: RowPlan[];
  isLoading: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
}

export function PlanPreview({ total, rows, isLoading, hasMore, onLoadMore }: Props) {
  const summary = summarize(rows);
  const applying = rows.filter((r) => r.skipped === null).length;
  const skipped = rows.length - applying;

  return (
    <div className='space-y-3'>
      <div className='space-y-1'>
        <p className='text-base font-semibold'>
          対象 <span className='tabular-nums'>{total.toLocaleString('ja-JP')}</span> 件
        </p>
        <p data-testid='plan-summary' className='text-xs font-medium text-muted-foreground'>
          {hasMore ? `先頭 ${rows.length} 件の内訳` : `全 ${rows.length} 件の内訳`}
          {rows.length > 0 && ` · 適用 ${applying} / スキップ ${skipped}`}
        </p>
      </div>

      {summary.length > 0 && (
        <div className='flex flex-wrap gap-1'>
          {summary.map((s) => (
            <span
              key={s.label}
              className='inline-flex h-5.5 items-center gap-1 rounded-full bg-muted px-2 text-[11px] font-medium text-muted-foreground'
            >
              {s.label} {s.count}
            </span>
          ))}
        </div>
      )}

      {/* 凡例。PlanCell の2形（空欄を埋める/置き換える）を小さく再現する */}
      <div className='flex flex-wrap gap-2'>
        <span className='rounded-lg bg-muted px-2 py-1 text-xs font-medium text-muted-foreground'>
          空欄を埋める
        </span>
        <span className='rounded-lg border border-warning bg-warning-soft px-2 py-1 text-xs font-medium text-muted-foreground'>
          既にある値を置き換える
        </span>
      </div>

      <div className='overflow-hidden rounded-xl border border-border'>
        {rows.map((row) => (
          <PlanRow key={row.collectedId} row={row} />
        ))}
      </div>

      {hasMore && (
        <Button type='button' size='sm' variant='outline' disabled={isLoading} onClick={onLoadMore}>
          {isLoading && <BrandSpinner size={16} />}
          すべての明細を読み込む（残り {(total - rows.length).toLocaleString('ja-JP')} 件）
        </Button>
      )}
    </div>
  );
}
