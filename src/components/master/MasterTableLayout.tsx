import { Plus, Filter, X, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useIsNarrowViewport } from '@/hooks/useIsNarrowViewport';

interface Props {
  title?: string;
  /** 一覧の件数。絞り込みが効いていなければ `total件`、効いていれば `shown / total件` */
  count?: { shown: number; total: number };
  /** どちらも省略すると検索欄を出さない（サーバ側ページングの一覧など、題名検索を持たない画面） */
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  /** 省略すると追加ボタンを出さない（追加操作を持たない画面がヘッダーを流用するため） */
  onAdd?: () => void;
  addLabel?: string;
  /** ソートドロップダウン等を挿入するスロット */
  sortControl?: React.ReactNode;
  /** 絞り込みボタン（ドロワー等）を挿入するスロット。sortControl の後・actions の前に置く */
  filterControl?: React.ReactNode;
  /** 画面固有の操作（CSV 等）を挿入するスロット。絞り込みと追加の間に置く */
  actions?: React.ReactNode;
  /** 指定するとフィルターボタンを表示する（タグページ用） */
  onFilter?: () => void;
  /** フィルター適用中のラベル（フィルターボタン内に表示） */
  activeFilterLabel?: string;
  /** activeFilterLabel を解除するハンドラ */
  onFilterClear?: () => void;
  children: React.ReactNode;
}

function formatCount(count: { shown: number; total: number }): string {
  return count.shown === count.total ? `${count.total}件` : `${count.shown} / ${count.total}件`;
}

export function MasterTableLayout({
  title,
  count,
  searchValue = '',
  onSearchChange,
  onAdd,
  addLabel = '追加',
  sortControl,
  filterControl,
  actions,
  onFilter,
  activeFilterLabel,
  onFilterClear,
  children
}: Props) {
  // パンくずが出る幅（AppLayout の isNarrowMode と同じ 1024px 未満）ではタイトルが重複するので見た目から外し、
  // 件数は検索欄の中の右端へ移す（操作の行に置くと SP で追加ボタンが次の行へ落ちる）。検索欄の無い画面は
  // 操作の行の左端。件数を CSS で片方隠すと DOM に 2 つ残るため、描画する場所を 1 つに決める
  const isNarrow = useIsNarrowViewport();
  const countInSearch = isNarrow && !!onSearchChange && !!count;
  const countNode = count && (
    <span
      className={cn(
        'shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground',
        isNarrow && (countInSearch ? 'pointer-events-none' : 'mr-auto')
      )}
    >
      {formatCount(count)}
    </span>
  );
  return (
    // 横並びにするかはヘッダー自身の幅で決める（画面幅ではない）。絞り込みドロワーを開いて本文が
    // 左へ寄ると画面幅は広いままヘッダーだけ狭くなり、タイトルが割れて追加ボタンが次の行へ落ちるため
    <div className='@container flex flex-col gap-4 h-full'>
      <div className='flex flex-col gap-3 @4xl:flex-row @4xl:items-center shrink-0'>
        {isNarrow
          ? title && <span className='sr-only'>{title}</span>
          : (title || count) && (
              <div className='flex min-w-0 items-baseline gap-2'>
                {title && <span className='whitespace-nowrap text-xl font-semibold'>{title}</span>}
                {countNode}
              </div>
            )}
        <div
          data-list-actions
          className='flex items-center gap-2 w-full @4xl:w-auto @4xl:ml-auto flex-wrap'
        >
          {onSearchChange && (
            // SP 幅では検索欄だけで 1 行を取る。並び替え・絞り込み・追加と同じ行に詰めると文字が見えなくなる
            <div
              data-list-search
              className='relative flex items-center flex-1 max-sm:basis-full sm:flex-none sm:w-72'
            >
              <Filter
                size={14}
                className='absolute left-3 text-muted-foreground pointer-events-none'
              />
              <Input
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder='キーワードで絞り込み'
                className={cn(
                  'pl-8 h-9 text-sm bg-card border-border',
                  countInSearch ? 'pr-24' : 'pr-7'
                )}
              />
              <div className='absolute right-2 flex items-center gap-1.5'>
                {countInSearch && countNode}
                {searchValue && (
                  <button
                    onClick={() => onSearchChange('')}
                    className='text-muted-foreground hover:text-foreground transition-colors'
                    aria-label='クリア'
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          )}
          {isNarrow && !countInSearch && countNode}
          {sortControl}
          {filterControl}
          {onFilter && (
            <Button
              variant='outline'
              size='sm'
              aria-label='絞り込み'
              onClick={onFilter}
              className={cn(
                'h-9 gap-1.5 shrink-0 border-border bg-card text-sm',
                activeFilterLabel && 'border-muted-foreground/50'
              )}
            >
              <SlidersHorizontal size={14} />
              {activeFilterLabel ? (
                <>
                  <span className='text-foreground/80'>{activeFilterLabel}</span>
                  <button
                    aria-label='フィルター解除'
                    onClick={(e) => {
                      e.stopPropagation();
                      onFilterClear?.();
                    }}
                    className='text-muted-foreground hover:text-foreground transition-colors ml-0.5'
                  >
                    <X size={12} />
                  </button>
                </>
              ) : (
                <span>絞り込み</span>
              )}
            </Button>
          )}
          {actions}
          {onAdd && (
            <Button onClick={onAdd} size='sm' className='shrink-0'>
              <Plus size={15} className='mr-1.5' />
              {addLabel}
            </Button>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}
