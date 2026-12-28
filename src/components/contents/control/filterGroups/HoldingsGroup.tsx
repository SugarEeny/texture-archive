import { ControlGroup, ControlField } from '../ControlGroup';
import { FilterContentListSection, FilterPlatformSection } from '../../filter/FilterSections';
import { FilterPlatformTypePills } from '../../filter/FilterSections/FilterPlatformTypePills';
import { useMasterData } from '../../../../contexts/useMasterData';
import type { useFilterControls } from '../../../../hooks/useFilterControls';

type Controls = ReturnType<typeof useFilterControls>;
type Props = Pick<Controls, 'filterState' | 'updateFilter' | 'toggleArray' | 'isPlatformDisabled'>;

/** 所蔵: マイリスト・プラットフォーム */
export function HoldingsGroup({
  filterState,
  updateFilter,
  toggleArray,
  isPlatformDisabled
}: Props) {
  const masterData = useMasterData();
  return (
    <ControlGroup title='所蔵'>
      <ControlField label='マイリスト' testId='filter-section-contentList'>
        <FilterContentListSection
          value={filterState.list}
          onChange={(list) => updateFilter({ list })}
        />
      </ControlField>
      <ControlField
        label='プラットフォーム'
        testId='filter-section-platforms'
        aside={
          <FilterPlatformTypePills
            selected={filterState.platformTypes}
            onToggle={(type) => toggleArray('platformTypes', type)}
          />
        }
      >
        <FilterPlatformSection
          platforms={masterData.platforms}
          draft={filterState}
          onToggle={toggleArray}
          isPlatformDisabled={isPlatformDisabled}
        />
      </ControlField>
    </ControlGroup>
  );
}
