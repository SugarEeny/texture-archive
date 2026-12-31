import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { PeopleListLayout } from '@/components/people/PeopleListLayout';
import { PeopleViewToggle } from '@/components/people/PeopleViewToggle';
import { CatalogCollection, type CatalogItemMode } from '@/components/common/CatalogCollection';
import { MasterSortSelect } from '@/components/master/MasterSortSelect';
import { TagCard } from '@/components/tags/TagCard';
import { TagRow } from '@/components/tags/TagRow';
import { TagCategoryChips } from '@/components/tags/TagCategoryChips';
import { useMasterData } from '@/contexts/useMasterData';
import { useTagData } from '@/contexts/useTagData';
import { usePeopleViewMode } from '@/hooks/usePeopleViewMode';
import { useTagOverview } from '@/hooks/useTagOverview';
import { useTagListControls } from '@/hooks/useTagListControls';
import { setPeopleViewMode } from '@/utils/peopleViewStore';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { countSortChoices, textSortChoices } from '@/utils/masterSort';

const SORT_OPTIONS = [
  ...textSortChoices('title', '名前'),
  ...countSortChoices('contentCount', '作品')
];

// カード: 正方形の画像が主役なので、人物カード（432px）より細かい 160px を最小幅にする
const CARD_GRID_CLASS = 'grid grid-cols-[repeat(auto-fill,minmax(min(160px,100%),1fr))] gap-4';

/** タグ一覧（閲覧用）。クリエイター一覧と同構成: 検索 + カテゴリチップ + 表示切替 + 並べ替え */
export default function TagsPage() {
  const { tags, isLoading } = useTagOverview();
  const navigate = useNavigate();
  const viewMode = usePeopleViewMode();
  const { tagCategories } = useTagData();
  const { maturityRatings } = useMasterData();
  const c = useTagListControls(tags);

  const categoryNameById = useMemo(
    () => new Map(tagCategories.map((cat) => [cat.id, cat.name])),
    [tagCategories]
  );
  const maturityNameById = useMemo(
    () => new Map(maturityRatings.map((m) => [m.id, m.name])),
    [maturityRatings]
  );

  const { rows } = c;
  const renderItem = useCallback(
    (index: number, mode: CatalogItemMode) => {
      const tag = rows[index];
      const categoryName =
        tag.categoryId === null ? null : (categoryNameById.get(tag.categoryId) ?? null);
      const onClick = () => navigate(`/tags/${tag.id}`);
      if (mode === 'card')
        return <TagCard tag={tag} categoryName={categoryName} onClick={onClick} />;
      return (
        <TagRow
          tag={tag}
          categoryName={categoryName}
          maturityNameById={maturityNameById}
          onClick={onClick}
          onThumbnailClick={(contentId) => navigate(`/contents/${contentId}`)}
        />
      );
    },
    [rows, categoryNameById, maturityNameById, navigate]
  );

  return (
    <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
      <div className='mx-auto flex h-full max-w-6xl flex-col'>
        <div className='flex-1 min-h-0'>
          <PeopleListLayout
            title='タグ'
            searchValue={c.search}
            onSearchChange={c.setSearch}
            viewControl={<PeopleViewToggle value={viewMode} onChange={setPeopleViewMode} />}
            sortControl={
              <MasterSortSelect
                options={SORT_OPTIONS}
                sortKey={c.sortKey}
                sortDir={c.sortDir}
                onChange={c.setSort}
              />
            }
          >
            <div className='flex h-full min-h-0 flex-col gap-3'>
              <TagCategoryChips
                categories={tagCategories}
                counts={c.counts}
                total={c.total}
                value={c.categoryId}
                onChange={c.setCategoryId}
              />
              <CatalogCollection
                itemCount={rows.length}
                viewMode={viewMode}
                isLoading={isLoading}
                search={c.search}
                renderItem={renderItem}
                cardGridClassName={CARD_GRID_CLASS}
                storageKey={c.storageKey}
              />
            </div>
          </PeopleListLayout>
        </div>
      </div>
    </div>
  );
}
