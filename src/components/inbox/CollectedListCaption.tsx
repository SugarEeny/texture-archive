import { ArrowUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { filterChips, sortShortLabel } from '../../utils/collected/collectedFilterSummary';
import type { CollectedListFilters } from '../../hooks/inbox/useCollectedList';

interface Props {
  filters: CollectedListFilters;
  /** 今の条件での総件数 */
  total: number;
  /** status を無視した母集団の件数（counts.all） */
  allCount: number;
  loading: boolean;
}

/**
 * 一覧の上のキャプション: 「21 / 26 件」+ 効いている条件のチップ + 右端に並び順（どれも押せない）。
 * 高さ h-7 固定で折り返さない。読み込み中は件数の文字だけ隠す（高さを保つ）
 */
export function CollectedListCaption({ filters, total, allCount, loading }: Props) {
  const chips = filterChips(filters);
  // SP の左列は一覧の行を端まで広げるため -mx-2 しているので、ここで戻して検索欄と左端を揃える
  return (
    <div className='flex h-7 items-center gap-2 text-xs max-lg:px-2 font-medium text-muted-foreground'>
      <span className={cn('shrink-0 whitespace-nowrap', loading && 'invisible')}>
        <span className='font-semibold text-foreground'>{total.toLocaleString()}</span>
        {` / ${allCount.toLocaleString()} 件`}
      </span>
      <div className='flex min-w-0 items-center gap-2 overflow-hidden'>
        {chips.map((chip) => (
          <span
            key={chip}
            className='inline-flex h-[22px] shrink-0 items-center whitespace-nowrap rounded-full bg-primary-soft px-2 text-[11px] font-medium text-primary'
          >
            {chip}
          </span>
        ))}
      </div>
      <span className='ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap'>
        <ArrowUpDown aria-hidden className='size-3.5' />
        {sortShortLabel(filters.sort)}
      </span>
    </div>
  );
}
