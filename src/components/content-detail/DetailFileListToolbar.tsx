import { Search } from 'lucide-react';
import { Input } from '../ui/input';
import { FILE_SORT_OPTIONS, toggleFileSort, type FileSortState } from '../../utils/fileListSort';
import { cn } from '../../lib/utils';

interface Props {
  query: string;
  onQueryChange: (v: string) => void;
  sort: FileSortState;
  onSortChange: (next: FileSortState) => void;
  /** 絞り込み後 / 全体の件数 */
  shown: number;
  total: number;
}

/**
 * ファイル一覧の絞り込みと並べ替え（§7.7-4）。
 *
 * `common/SearchInput` は使わない。あちらは Enter 送信の検索ボタンを常に出す作りで、
 * ここが欲しいのは「打ちながら即座に絞る」形。
 */
export function DetailFileListToolbar({
  query,
  onQueryChange,
  sort,
  onSortChange,
  shown,
  total
}: Props) {
  return (
    <div className='flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2'>
      <div className='relative min-w-40 grow'>
        <Search className='pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground' />
        <Input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder='ファイル名で絞り込み'
          aria-label='ファイル名で絞り込み'
          className='h-8 pl-8 text-sm'
        />
      </div>
      <div className='flex shrink-0 items-center gap-1'>
        {FILE_SORT_OPTIONS.map((o) => {
          const isActive = sort.key === o.key;
          return (
            <button
              key={o.key}
              type='button'
              aria-pressed={isActive}
              onClick={() => onSortChange(toggleFileSort(sort, o.key))}
              className={cn(
                'rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                isActive
                  ? 'bg-primary-soft text-primary'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              {o.label}
              {isActive && <span className='ml-0.5'>{sort.dir === 'asc' ? '↑' : '↓'}</span>}
            </button>
          );
        })}
      </div>
      {shown !== total && (
        <span className='shrink-0 text-[11px] text-muted-foreground tabular-nums'>
          {shown} / {total}
        </span>
      )}
    </div>
  );
}
