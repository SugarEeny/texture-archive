import { useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { PeopleDetailHeader } from '../components/people/PeopleDetailHeader';
import { PeopleRoleChips } from '../components/people/PeopleRoleChips';
import { PeopleWorksSection } from '../components/people/PeopleWorksSection';
import { usePeopleProfile } from '../hooks/usePeopleProfile';
import { useInfiniteContents } from '../hooks/useInfiniteContents';
import { useSortState } from '../hooks/useSortState';
import { useCatalogWorksLayout } from '../hooks/useCatalogWorksLayout';
import { useFavorites } from '../hooks/useFavorites';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { creatorCoverUrl } from '@/utils/bannerImage';
import { BrandSpinner } from '@/components/common/BrandSpinner';

export default function CreatorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const creatorId = Number(id);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeRole = searchParams.get('role');
  const { profile, isLoading, notFound } = usePeopleProfile('creator', creatorId);
  const { sortState, setSortState } = useSortState();
  const [worksLayout, setWorksLayout] = useCatalogWorksLayout();
  const { favoritedAtById, toggle: toggleFavorite } = useFavorites('creator');

  const handleRoleChange = useCallback(
    (role: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (role) next.set('role', role);
          else next.delete('role');
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const options = {
    creatorId,
    ...(activeRole && { creatorRole: activeRole }),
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
        <p className='text-sm'>クリエイターが見つかりません</p>
        <button
          type='button'
          className='text-sm text-muted-foreground underline'
          onClick={() => navigate('/creators')}
        >
          クリエイター一覧へ戻る
        </button>
      </div>
    );
  }

  return (
    // 左右ガターはここで一括して持つ（ヘッダー・ソート行・作品カードの左端を揃えるため）。
    // 値は一覧ページ（/creators）と同じ FLUSH_PX_MASTER
    <div className={`flex flex-col h-full ${FLUSH_PX_MASTER}`}>
      <PeopleDetailHeader
        kind='creator'
        id={profile.id}
        name={profile.name}
        distinguishingText={profile.distinguishingText}
        iconPath={profile.iconPath}
        coverUrl={creatorCoverUrl({ id: profile.id, coverPath: profile.coverPath })}
        totalCount={profile.totalCount}
        aliases={profile.aliases}
        adult={profile.adult === true}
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
          toolbarStart={
            <PeopleRoleChips
              roleCounts={profile.roleCounts}
              totalCount={profile.totalCount}
              activeRole={activeRole}
              onRoleChange={handleRoleChange}
            />
          }
        />
      </div>
    </div>
  );
}
