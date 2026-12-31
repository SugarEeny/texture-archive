import { useEffect, useRef } from 'react';
import { SearchX } from 'lucide-react';
import { Virtuoso, type Components, type VirtuosoHandle } from 'react-virtuoso';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { Button } from '@/components/ui/button';
import type { FolderImportItemDto } from '@/types/folderImport';
import { matchRowId } from '@/utils/folderImport/importItemView';
import { MatchRow } from './MatchRow';

/** 毎回作り直すと一覧ごと描き直しになるので、外に置く */
const LIST_COMPONENTS: Components<FolderImportItemDto, { hasMore: boolean }> = {
  Footer: ({ context }) =>
    context.hasMore ? (
      <div className='flex justify-center py-4'>
        <BrandSpinner size={16} className='text-muted-foreground' />
      </div>
    ) : null
};

interface Props {
  items: FolderImportItemDto[];
  selectedId: number | null;
  narrow: boolean;
  hasMore: boolean;
  isPicked: (item: FolderImportItemDto) => boolean;
  onSelect: (item: FolderImportItemDto) => void;
  onToggle: (item: FolderImportItemDto) => void;
  onLoadMore: () => void;
  onClearSearch: (() => void) | null;
}

/** 照合の一覧（仮想スクロール）。↑↓ と決定のキーは MatchStep がまとめて受ける */
export function MatchList({
  items,
  selectedId,
  narrow,
  hasMore,
  isPicked,
  onSelect,
  onToggle,
  onLoadMore,
  onClearSearch
}: Props) {
  const virtuosoRef = useRef<VirtuosoHandle>(null);
  const selectedIndex = items.findIndex((item) => item.id === selectedId);

  // キーで選択を動かしたときに、見えている範囲へ入れる
  useEffect(() => {
    if (selectedIndex >= 0) virtuosoRef.current?.scrollIntoView({ index: selectedIndex });
  }, [selectedIndex]);

  if (items.length === 0) {
    return (
      <div className='flex flex-col items-center gap-2 py-16 text-center'>
        <SearchX size={28} strokeWidth={1.5} className='text-muted-foreground' />
        <p className='text-sm font-semibold'>この条件に合うものはありません</p>
        {onClearSearch === null ? (
          <p className='text-xs font-medium text-muted-foreground'>ほかの区分を選んでください</p>
        ) : (
          <Button type='button' variant='outline' size='sm' onClick={onClearSearch}>
            絞り込みを消す
          </Button>
        )}
      </div>
    );
  }
  return (
    <div
      role='listbox'
      aria-label='照合の一覧'
      aria-activedescendant={selectedId === null ? undefined : matchRowId(selectedId)}
      tabIndex={0}
      className='h-full'
    >
      <Virtuoso
        ref={virtuosoRef}
        data={items}
        fixedItemHeight={narrow ? 80 : 56}
        computeItemKey={(_index, item) => item.id}
        endReached={onLoadMore}
        increaseViewportBy={400}
        itemContent={(_index, item) => (
          <MatchRow
            item={item}
            selected={item.id === selectedId}
            picked={isPicked(item)}
            narrow={narrow}
            onSelect={onSelect}
            onToggle={onToggle}
          />
        )}
        context={{ hasMore }}
        components={LIST_COMPONENTS}
      />
    </div>
  );
}
