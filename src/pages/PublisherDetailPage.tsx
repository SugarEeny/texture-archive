import { useParams, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { PeopleDetailHeader } from '../components/people/PeopleDetailHeader';
import { PeopleWorksSection } from '../components/people/PeopleWorksSection';
import { usePeopleProfile } from '../hooks/usePeopleProfile';
import { useInfiniteContents } from '../hooks/useInfiniteContents';
import { useSortState } from '../hooks/useSortState';
import { useCatalogWorksLayout } from '../hooks/useCatalogWorksLayout';
import { useFavorites } from '../hooks/useFavorites';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { BrandSpinner } from '@/components/common/BrandSpinner';

export default function PublisherDetailPage() {
  const { id } = useParams<{ id: string }>();
  const publisherId = Number(id);
  const navigate = useNavigate();
  const { profile, isLoading, notFound } = usePeopleProfile('publisher', publisherId);
  const { sortState, setSortState } = useSortState();
  const [worksLayout, setWorksLayout] = useCatalogWorksLayout();
  const { favoritedAtById, toggle: toggleFavorite } = useFavorites('publisher');

  const options = {
    publisherId,
    ...(sortState.length > 0 && { sortState })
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
        <p className='text-sm'>パブリッシャーが見つかりません</p>
        <button
          type='button'
          className='text-sm text-muted-foreground underline'
          onClick={() => navigate('/publishers')}
        >
          パブリッシャー一覧へ戻る
        </button>
      </div>
    );
  }

  return (
    // 左右ガターの持ち方は CreatorDetailPage と同型
    <div className={`flex flex-col h-full ${FLUSH_PX_MASTER}`}>
      <PeopleDetailHeader
        kind='publisher'
        id={profile.id}
        name={profile.name}
        iconPath={profile.iconPath}
        totalCount={profile.totalCount}
        aliases={profile.aliases}
        links={profile.links}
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
          layout={worksLayout}
          onLayoutChange={setWorksLayout}
        />
      </div>
    </div>
  );
}
