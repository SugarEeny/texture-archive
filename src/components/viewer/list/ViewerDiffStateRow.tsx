/**
 * 責務: ギャラリー「差分」タブの状態行。計算結果の要約（自動判定 / 手動修正あり・件数・
 *       計算日時）と、選択モードの切替・再計算の起点を並べる帯
 * 利用元: ViewerDiffListBody（予定）
 * 依存: なし（表示のみ。計算・選択モードの実体は呼び出し元が持つ）
 * 注意: デザイン出典: キャンバス A-1（セクション積み）。帯は面を敷かない（§6.3）。
 *       `status` が 'computed' でなければ何も描かない — 未計算 / 0 組は
 *       `ViewerDiffEmptyState` の役目なので、ここでは二重に文言を出さない。
 *       `canEdit`（admin のみ true）が false なら右側の操作列（選択・再計算）を描かない。
 *       SP（祖先の `@container` 幅が 48rem 未満）では `@max-3xl:` で 2 段に折る
 *       （`ViewerAttributeSelectionBar` と同じ作法）。
 */
import { Layers, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../ui/button';

interface Props {
  status: 'none' | 'computed' | null;
  groupCount: number;
  pageCount: number;
  /** ISO 文字列 */
  computedAt: string | null;
  edited: boolean;
  canEdit: boolean;
  selecting: boolean;
  onToggleSelecting: () => void;
  onRecompute: () => void;
  recomputing: boolean;
}

export function ViewerDiffStateRow({
  status,
  groupCount,
  pageCount,
  computedAt,
  edited,
  canEdit,
  selecting,
  onToggleSelecting,
  onRecompute,
  recomputing
}: Props) {
  if (status !== 'computed') return null;

  const dateLabel = computedAt !== null ? new Date(computedAt).toLocaleDateString('ja-JP') : null;

  return (
    <div
      data-testid='diff-state-row'
      className='flex shrink-0 items-center justify-between gap-4 border-b border-border px-4 py-2 @max-3xl:flex-col @max-3xl:items-stretch @max-3xl:gap-2'
    >
      <div className='flex items-center gap-2'>
        <Layers size={16} className='shrink-0 text-muted-foreground' aria-hidden />
        <div className='flex items-center gap-1.5 text-sm'>
          {edited ? (
            <span className='rounded-full border border-warning px-2 py-0.5 text-xs font-medium text-warning'>
              手動修正あり
            </span>
          ) : (
            <span className='font-medium'>自動判定</span>
          )}
          <span className='text-muted-foreground'>
            · {groupCount} 組 / {pageCount} 枚{dateLabel !== null && ` · ${dateLabel} 計算`}
          </span>
        </div>
      </div>
      {canEdit && (
        <div className='flex items-center gap-1 @max-3xl:justify-end'>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            aria-pressed={selecting}
            onClick={onToggleSelecting}
            className={cn(
              selecting && 'bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary'
            )}
          >
            選択
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            onClick={onRecompute}
            disabled={recomputing}
          >
            <RefreshCw className={cn('size-4', recomputing && 'animate-spin')} aria-hidden />
            {recomputing ? '計算中…' : '再計算'}
          </Button>
        </div>
      )}
    </div>
  );
}
