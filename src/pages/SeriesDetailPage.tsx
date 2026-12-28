import { useParams, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { SeriesDetailHeader } from '../components/series/SeriesDetailHeader';
import {
  PeopleWorksSection,
  type PeopleWorksSortOption
} from '../components/people/PeopleWorksSection';
import { usePeopleProfile } from '../hooks/usePeopleProfile';
import { useInfiniteContents } from '../hooks/useInfiniteContents';
import { useSortState } from '../hooks/useSortState';
import { useFavorites } from '../hooks/useFavorites';
import { useCatalogWorksLayout } from '../hooks/useCatalogWorksLayout';
import type { SortState } from '../types/ui';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { BrandSpinner } from '@/components/common/BrandSpinner';

// シリーズは巻数順に読むのが自然なため既定を1巻→N巻にする。
// volNumber は同値・未設定（null は sortBuilder が末尾へ回す）があり得るため
// releaseDate を第2キーに添えてページングを安定させる
const DEFAULT_SORT: SortState = [
  { field: 'volNumber', order: 'asc' },
  { field: 'releaseDate', order: 'asc' }
];

// 並べ替えは種別の混ざる一覧なので「発売」ではなく中立の「リリース」（releaseDateLabel.ts の中立語と同じ語）
const SORT_OPTIONS: PeopleWorksSortOption[] = [
  { value: 'default', label: '巻数順（既定）', item: null },
  { value: 'volNumber:desc', label: '巻数の新しい順', item: { field: 'volNumber', order: 'desc' } },
  {
    value: 'releaseDate:desc',
    label: 'リリースが新しい順',
    item: { field: 'releaseDate', order: 'desc' }
  },
  { value: 'title:asc', label: 'タイトル順', item: { field: 'title', order: 'asc' } },
  { value: 'rating:desc', label: '評価が高い順', item: { field: 'rating', order: 'desc' } }
];

export default function SeriesDetailPage() {
  const { id } = useParams<{ id: string }>();
  const seriesId = Number(id);
  const navigate = useNavigate();
  const { profile, isLoading, notFound } = usePeopleProfile('series', seriesId);
  const { sortState, setSortState } = useSortState();
  const { favoritedAtById, toggle: toggleFavorite } = useFavorites('series');
  const [worksLayout, setWorksLayout] = useCatalogWorksLayout();

  const options = {
    seriesId,
    sortState: sortState.length > 0 ? sortState : DEFAULT_SORT
  };
  const {
    products,
    isLoading: isLoadingWorks,
    hasMore,
    loadMore,
    cacheKey
  } = useInfiniteContents(20, '', options);

  if (isLoading) {
    return (
      <div className='flex items-center justify-center py-24' data-testid='loading-spinner'>
        <BrandSpinner size={32} className='text-muted-foreground' />
      </div>
    );
  }

  if (notFound || !profile) {
    return (
      <div className='flex flex-col items-center justify-center py-24 gap-3 text-destructive'>
        <AlertCircle className='size-8' />
        <p className='text-sm'>シリーズが見つかりません</p>
        <button
          type='button'
          className='text-sm text-muted-foreground underline'
          onClick={() => navigate('/series')}
        >
          シリーズ一覧へ戻る
        </button>
      </div>
    );
  }

  return (
    // 左右ガターの持ち方は PublisherDetailPage と同型
    <div className={`flex flex-col h-full ${FLUSH_PX_MASTER}`}>
      <SeriesDetailHeader
        profile={profile}
        isFavorite={favoritedAtById.has(profile.id)}
        onToggleFavorite={(next) => toggleFavorite(profile.id, next)}
      />
      <div className='flex-1 min-h-0'>
        <PeopleWorksSection
          products={products}
          isLoading={isLoadingWorks}
          hasMore={hasMore}
          loadMore={loadMore}
          cacheKey={cacheKey}
          sortState={sortState}
          onSortStateChange={setSortState}
          sortOptions={SORT_OPTIONS}
          layout={worksLayout}
          onLayoutChange={setWorksLayout}
        />
      </div>
    </div>
  );
}
