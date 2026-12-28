import { useCallback, type ReactNode } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import ContentList from '../contents/ContentList';
import { WorksLayoutToggle } from './WorksLayoutToggle';
import { ViewerVariantModal } from '../viewer/ViewerVariantModal';
import { useCardVariantModal } from '../../hooks/useCardVariantModal';
import type { CatalogWorksLayout } from '../../utils/catalogWorksLayoutStore';
import type { Content, SortItem, SortState } from '../../types/ui';
import type { UseContentSelectionReturn } from '../../hooks/useContentSelection';

// クリエイター/パブリッシャー個別ページは選択モード（一括削除等）を持たない読み取り専用の一覧。
// ContentList は selection を必須で要求するため、常に「未選択・選択不可」を返す固定オブジェクトを渡す
// （共有の ContentSelectionContext を渡すと ctrl/cmd+click 等で意図せず選択モードに入り得るため避ける）
const INERT_SELECTION: UseContentSelectionReturn = {
  selectedIds: new Set(),
  selectionMode: false,
  selectedCount: 0,
  selectionModeRef: { current: false },
  isSelected: () => false,
  handleCardClick: () => false,
  addToSelection: () => {},
  removeFromSelection: () => {},
  clearSelection: () => {}
};

export interface PeopleWorksSortOption {
  value: string;
  label: string;
  item: SortItem | null;
}

// 並べ替えは種別の混ざる一覧なので「発売」ではなく中立の「リリース」（releaseDateLabel.ts の中立語と同じ語）
const SORT_OPTIONS: PeopleWorksSortOption[] = [
  { value: 'default', label: '新しい順（既定）', item: null },
  { value: 'date:asc', label: '登録が古い順', item: { field: 'date', order: 'asc' } },
  {
    value: 'releaseDate:desc',
    label: 'リリースが新しい順',
    item: { field: 'releaseDate', order: 'desc' }
  },
  {
    value: 'releaseDate:asc',
    label: 'リリースが古い順',
    item: { field: 'releaseDate', order: 'asc' }
  },
  { value: 'title:asc', label: 'タイトル順', item: { field: 'title', order: 'asc' } },
  { value: 'rating:desc', label: '評価が高い順', item: { field: 'rating', order: 'desc' } }
];

interface PeopleWorksSectionProps {
  products: Content[];
  isLoading: boolean;
  hasMore: boolean;
  loadMore: () => void;
  cacheKey?: string;
  sortState: SortState;
  onSortStateChange: (next: SortState) => void;
  /** 並び替えの選択肢。既定は「新しい順」始まり（シリーズ個別ページは巻数順始まりを渡す） */
  sortOptions?: PeopleWorksSortOption[];
  /** 作品一覧の表示形式（カード / ギャラリー）。layout と onLayoutChange が両方あるときだけ切替トグルを出す */
  layout?: CatalogWorksLayout;
  onLayoutChange?: (next: CatalogWorksLayout) => void;
  /** ツールバー行の左端に置く内容（役割チップ等）。右側のトグル + セレクトは右寄せのまま */
  toolbarStart?: ReactNode;
}

/**
 * クリエイター/パブリッシャー/シリーズ個別ページの作品一覧:
 * 並び替えセレクト＋ContentList（選択モード無し）
 */
export function PeopleWorksSection({
  products,
  isLoading,
  hasMore,
  loadMore,
  cacheKey,
  sortState,
  onSortStateChange,
  sortOptions = SORT_OPTIONS,
  layout,
  onLayoutChange,
  toolbarStart
}: PeopleWorksSectionProps) {
  const { open, members, openVariantModal, closeModal, handleSelect } = useCardVariantModal();

  const currentValue =
    sortState.length > 0 ? `${sortState[0].field}:${sortState[0].order}` : 'default';

  const handleValueChange = useCallback(
    (value: string) => {
      const option = sortOptions.find((o) => o.value === value);
      onSortStateChange(option?.item ? [option.item] : []);
    },
    [onSortStateChange, sortOptions]
  );

  const showLayoutToggle = layout !== undefined && onLayoutChange !== undefined;
  const sortSelect = (
    <Select value={currentValue} onValueChange={handleValueChange}>
      <SelectTrigger className='h-9 w-40 text-sm bg-card border-border'>
        <SelectValue placeholder='並び替え' />
      </SelectTrigger>
      <SelectContent className='z-[80]'>
        {sortOptions.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className='flex flex-col gap-4 h-full'>
      {/* 左右の余白はページルート側（FLUSH_PX_MASTER）が持つ。ここで付けると ContentList と左右がずれる */}
      {showLayoutToggle || toolbarStart ? (
        <div className='flex items-center gap-2'>
          <div className='min-w-0 flex-1'>{toolbarStart}</div>
          {showLayoutToggle && <WorksLayoutToggle value={layout} onChange={onLayoutChange} />}
          {sortSelect}
        </div>
      ) : (
        <div className='flex justify-end'>{sortSelect}</div>
      )}
      <div className='flex-1 min-h-0'>
        {/* 一番下までスクロールしたときの下余白。ContentList の VirtuosoGrid は
            customScrollParent（#main-scroll-container）に対して自然高で描画され、
            この flex 親からははみ出す形になるため、高さ固定の親側に padding を付けても
            スクロール範囲は伸びない。はみ出す側（高さ自動のこのラッパー）に持たせる */}
        <div className='pb-[calc(1.25rem+env(safe-area-inset-bottom))]'>
          <ContentList
            products={products}
            isLoading={isLoading}
            hasMore={hasMore}
            loadMore={loadMore}
            selection={INERT_SELECTION}
            onShowVariants={openVariantModal}
            cacheKey={cacheKey}
            // 切替で再マウントする（位置は cacheKey のアンカーで保たれる）。未指定ならストアの viewMode に従う
            key={showLayoutToggle ? layout : undefined}
            layout={showLayoutToggle ? layout : undefined}
          />
        </div>
      </div>
      <ViewerVariantModal
        open={open}
        onOpenChange={(v) => {
          if (!v) closeModal();
        }}
        members={members}
        onSelect={handleSelect}
      />
    </div>
  );
}
