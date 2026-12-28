import { FilterSegment } from '../../../master/filter/FilterSegment';
import { ControlGroup, ControlField } from '../ControlGroup';
import { FilterTagSection } from '../../filter/FilterTagSection';
import { FilterPillSection } from '../../filter/FilterSections';
import { useFilterTagData } from '../../../../hooks/useFilterTagData';
import { useMasterData } from '../../../../contexts/useMasterData';
import type { useFilterControls } from '../../../../hooks/useFilterControls';

type Controls = ReturnType<typeof useFilterControls>;
type Props = Pick<Controls, 'filterState' | 'updateFilter' | 'toggleArray' | 'handleTagModeChange'>;

const TAG_MODE_OPTIONS = [
  { value: 'or', label: 'OR' },
  { value: 'and', label: 'AND' }
];

/** 作品の属性: 作品形式・成熟度レーティング・タグ */
export function AttributesGroup({
  filterState,
  updateFilter,
  toggleArray,
  handleTagModeChange
}: Props) {
  const masterData = useMasterData();
  const { allTags, tagCategories } = useFilterTagData();
  return (
    <ControlGroup title='作品の属性'>
      <ControlField label='作品形式' testId='filter-section-contentTypes'>
        <FilterPillSection
          items={masterData.contentTypes}
          selectedIds={filterState.contentTypes}
          onToggle={(id) => toggleArray('contentTypes', id)}
        />
      </ControlField>
      <ControlField label='成熟度レーティング' testId='filter-section-maturityRatings'>
        <FilterPillSection
          items={masterData.maturityRatings}
          selectedIds={filterState.maturityRatings}
          onToggle={(id) => toggleArray('maturityRatings', id)}
        />
      </ControlField>
      <ControlField
        label='タグ'
        testId='filter-section-tags'
        aside={
          <FilterSegment
            label='タグ一致モード'
            size='sm'
            options={TAG_MODE_OPTIONS}
            value={filterState.tagMode}
            onChange={(mode) => handleTagModeChange(mode === 'and' ? 'and' : 'or')}
          />
        }
      >
        <FilterTagSection
          filter={filterState}
          onFilterChange={updateFilter}
          allTags={allTags}
          tagCategories={tagCategories}
        />
      </ControlField>
    </ControlGroup>
  );
}
