import { useMemo } from 'react';
import { useParams, useNavigate, useLocation, Navigate, Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { TagDetailHeader } from '../components/tags/TagDetailHeader';
import { PeopleWorksSection } from '../components/people/PeopleWorksSection';
import { useTagProfile } from '../hooks/useTagProfile';
import { useInfiniteContents } from '../hooks/useInfiniteContents';
import { useSortState } from '../hooks/useSortState';
import { useCatalogWorksLayout } from '../hooks/useCatalogWorksLayout';
import { useTagData } from '../contexts/useTagData';
import { defaultFilterState } from '../types/ui';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { BrandSpinner } from '@/components/common/BrandSpinner';

/** タグ個別ページ（閲覧用）。CreatorDetailPage と同形: ヘッダー + 作品グリッド */
export default function TagDetailPage() {
  const { id } = useParams<{ id: string }>();
  const tagId = Number(id);
  const navigate = useNavigate();
  const { profile, isLoading, notFound, redirect } = useTagProfile(tagId);
  // 統合で消えたタグから転送されてきたときだけ、旧タグ名が入る
  const redirectedFrom = (useLocation().state as { redirectedFrom?: string } | null)
    ?.redirectedFrom;
  const { tagCategories } = useTagData();
  const { sortState, setSortState } = useSortState();
  const [worksLayout, setWorksLayout] = useCatalogWorksLayout();

  const options = useMemo(
    () => ({
      filterState: { ...defaultFilterState, includeTags: [tagId] },
      ...(sortState.length > 0 && { sortState })
    }),
    [tagId, sortState]
  );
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

  // 統合で消えたタグ: 引き継ぎ先へ移る（履歴は置き換え、戻るで転送を繰り返さない）
  if (redirect?.to.length === 1) {
    return (
      <Navigate
        to={`/tags/${redirect.to[0].id}`}
        replace
        state={{ redirectedFrom: redirect.fromTitle }}
      />
    );
  }

  // 分割で消えたタグ: どれか 1 つには決められないので、分割先を並べて選ばせる
  if (redirect && redirect.to.length > 1) {
    return (
      <div className='flex flex-col items-center justify-center gap-3 py-24'>
        <p className='text-sm'>「{redirect.fromTitle}」は次のタグに分割されました</p>
        <div className='flex flex-wrap justify-center gap-1.5'>
          {redirect.to.map((t) => (
            <Link
              key={t.id}
              to={`/tags/${t.id}`}
              className='rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent'
            >
              {t.title}
            </Link>
          ))}
        </div>
      </div>
    );
  }

  if (notFound || !profile) {
    return (
      <div className='flex flex-col items-center justify-center py-24 gap-3 text-destructive'>
        <AlertCircle className='size-8' />
        <p className='text-sm'>タグが見つかりません</p>
        <button
          type='button'
          className='text-sm text-muted-foreground underline'
          onClick={() => navigate('/tags')}
        >
          タグ一覧へ戻る
        </button>
      </div>
    );
  }

  const categoryName =
    profile.categoryId === null
      ? null
      : (tagCategories.find((c) => c.id === profile.categoryId)?.name ?? null);

  return (
    // 左右ガターはここで一括して持つ（ヘッダー・ソート行・作品カードの左端を揃えるため）
    <div className={`flex flex-col h-full ${FLUSH_PX_MASTER}`}>
      <TagDetailHeader
        id={profile.id}
        title={profile.title}
        iconPath={profile.iconPath}
        categoryName={categoryName}
        totalCount={profile.totalCount}
        parents={profile.parents}
        aliases={profile.aliases}
        adult={profile.adult}
      />
      {redirectedFrom && (
        <p className='pb-2 text-xs text-muted-foreground'>
          統合された旧タグ「{redirectedFrom}」から移動しました
        </p>
      )}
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
