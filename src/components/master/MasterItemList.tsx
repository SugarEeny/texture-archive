import { BrandSpinner } from '@/components/common/BrandSpinner';

interface Props {
  isLoading: boolean;
  isEmpty: boolean;
  search: string;
  /** 検索していないのに 0 件のときの文言。既定値を配らないマスタで案内に使う */
  emptyMessage?: string;
  /** 右ドロワーの絞り込み条件が effective か。true かつ 0 件なら条件側の文言を優先する */
  hasActiveFilters?: boolean;
  children: React.ReactNode;
}

function resolveEmptyText(props: {
  search: string;
  emptyMessage: string;
  hasActiveFilters: boolean;
}): string {
  // 絞り込み条件と検索語が両方効いているときは、条件側（より広い絞り込み）の文言を優先する
  if (props.hasActiveFilters) return '条件に一致するデータがありません';
  if (props.search) return `「${props.search}」に一致するデータがありません`;
  return props.emptyMessage;
}

export function MasterItemList({
  isLoading,
  isEmpty,
  search,
  emptyMessage = 'データがありません',
  hasActiveFilters = false,
  children
}: Props) {
  return (
    // p-1 -m-1: 行のフォーカス outline（2px + offset 2px）が overflow の境界で切れないよう、
    // 容器自身に 4px の余白を持たせて同じ幅だけ外へ張り出す（行の位置は変わらない）。
    // 内側の grid に付けても、余白ごと容器の外へ出て切られるので効かない
    <div className='flex-1 min-h-0 overflow-y-auto p-1 -m-1'>
      {isLoading ? (
        <div className='flex items-center justify-center py-16'>
          <BrandSpinner size={20} data-testid='loading-spinner' className='text-muted-foreground' />
        </div>
      ) : isEmpty ? (
        <div className='py-16 text-center text-sm text-muted-foreground/50'>
          {resolveEmptyText({ search, emptyMessage, hasActiveFilters })}
        </div>
      ) : (
        <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>{children}</div>
      )}
    </div>
  );
}
