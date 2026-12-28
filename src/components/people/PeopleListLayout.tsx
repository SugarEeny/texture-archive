import { Filter, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useIsNarrowViewport } from '@/hooks/useIsNarrowViewport';

interface Props {
  title: string;
  /** タイトルの横に出す件数（単位込みの整形済み文字列。例 '38人'）。未指定なら出さない */
  countLabel?: string;
  /** 検索欄の placeholder。未指定は「キーワードで絞り込み」 */
  searchPlaceholder?: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  /** 「お気に入りのみ」等の絞り込みトグルを挿入するスロット */
  filterControl?: React.ReactNode;
  /** カード⇄リスト切替トグル等を挿入するスロット */
  viewControl?: React.ReactNode;
  /** ソートドロップダウン等を挿入するスロット */
  sortControl?: React.ReactNode;
  children: React.ReactNode;
}

/** クリエイター / パブリッシャー一覧の閲覧用レイアウト。MasterTableLayout の追加ボタン無し版 */
export function PeopleListLayout({
  title,
  countLabel,
  searchPlaceholder = 'キーワードで絞り込み',
  searchValue,
  onSearchChange,
  filterControl,
  viewControl,
  sortControl,
  children
}: Props) {
  // パンくずが出る幅ではタイトルを見た目から外し、件数を検索欄の中の右端へ移す（MasterTableLayout と同じ）
  const isNarrow = useIsNarrowViewport();
  const countInSearch = isNarrow && countLabel !== undefined;
  const countNode = countLabel !== undefined && (
    <span
      className={cn(
        'text-sm text-muted-foreground',
        countInSearch && 'pointer-events-none whitespace-nowrap text-xs tabular-nums'
      )}
    >
      {countLabel}
    </span>
  );
  return (
    <div className='flex flex-col gap-4 h-full'>
      <div className='flex flex-col gap-3 sm:flex-row sm:items-center shrink-0'>
        {isNarrow ? (
          <span className='sr-only'>{title}</span>
        ) : countLabel === undefined ? (
          <span className='text-xl font-semibold'>{title}</span>
        ) : (
          <div className='flex items-baseline gap-2'>
            <span className='text-xl font-semibold'>{title}</span>
            {countNode}
          </div>
        )}
        <div className='flex items-center gap-2 w-full sm:w-auto sm:ml-auto flex-wrap'>
          {/* SP では検索欄だけで 1 行を使う（絞り込み・並び替えと並べると欄が狭く placeholder が欠ける） */}
          <div
            data-list-search
            className='relative flex items-center basis-full sm:basis-auto sm:flex-none sm:w-72'
          >
            <Filter
              size={14}
              className='absolute left-3 text-muted-foreground pointer-events-none'
            />
            <Input
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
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
          {filterControl}
          {viewControl && <div className='hidden sm:block'>{viewControl}</div>}
          {sortControl}
        </div>
      </div>
      {children}
    </div>
  );
}
