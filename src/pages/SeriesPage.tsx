import { useNavigate } from 'react-router-dom';
import { PeopleListLayout } from '@/components/people/PeopleListLayout';
import { PeopleCollection } from '@/components/people/PeopleCollection';
import { PeopleFavoriteFilterToggle } from '@/components/people/PeopleFavoriteFilterToggle';
import { MasterSortSelect } from '@/components/master/MasterSortSelect';
import { usePeopleOverview } from '@/hooks/usePeopleOverview';
import { usePeopleListControls } from '@/hooks/usePeopleListControls';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { countSortChoices, favoriteSortChoices, textSortChoices } from '@/utils/masterSort';

// Series.title はサーバー側で name として返されるためソートキーは name（→ /api/series/overview）
const SORT_OPTIONS = [
  ...textSortChoices('name', 'タイトル'),
  ...countSortChoices('contentCount', '作品'),
  ...favoriteSortChoices
];

export default function SeriesPage() {
  const { people, isLoading } = usePeopleOverview('series');
  const navigate = useNavigate();
  const {
    search,
    setSearch,
    favoriteOnly,
    setFavoriteOnly,
    rows,
    sortKey,
    sortDir,
    setSort,
    storageKey,
    onToggleFavorite
  } = usePeopleListControls('series', people);

  return (
    <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
      <div className='mx-auto flex h-full max-w-6xl flex-col'>
        <div className='flex-1 min-h-0'>
          <PeopleListLayout
            title='シリーズ'
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder='タイトルで絞り込み'
            countLabel={isLoading ? undefined : `${people.length}件`}
            filterControl={
              <PeopleFavoriteFilterToggle value={favoriteOnly} onChange={setFavoriteOnly} />
            }
            sortControl={
              <MasterSortSelect
                options={SORT_OPTIONS}
                sortKey={sortKey}
                sortDir={sortDir}
                onChange={setSort}
              />
            }
          >
            <PeopleCollection
              kind='series'
              people={rows}
              isLoading={isLoading}
              search={search}
              onPersonClick={(id) => navigate(`/series/${id}`)}
              onToggleFavorite={onToggleFavorite}
              storageKey={storageKey}
            />
          </PeopleListLayout>
        </div>
      </div>
    </div>
  );
}
