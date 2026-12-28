import { ControlGroup, ControlField } from '../ControlGroup';
import { FilterPillSection, FilterScoreSection, PillButton } from '../../filter/FilterSections';
import { PROGRESS_LABEL, PROGRESS_OPTIONS } from '@/utils/contentsFilter/progressLabels';
import { formatScoreRange } from '@/utils/contentsFilter/scoreRange';
import type { useFilterControls } from '../../../../hooks/useFilterControls';

type Controls = ReturnType<typeof useFilterControls>;
type Props = Pick<Controls, 'filterState' | 'updateFilter' | 'toggleArray' | 'handleScoreSelect'>;

const PROGRESS_ITEMS = PROGRESS_OPTIONS.map((o) => ({ id: o.value, name: o.label }));

/** 評価・消化: スコア・消化 */
export function RatingGroup({ filterState, updateFilter, toggleArray, handleScoreSelect }: Props) {
  const scoreText = formatScoreRange({ min: filterState.scoreMin, max: filterState.scoreMax });
  return (
    <ControlGroup title='評価・消化'>
      <ControlField
        label='スコア'
        testId='filter-section-score'
        aside={
          <div className='flex items-center gap-2'>
            {scoreText && <span className='text-xs text-muted-foreground'>{scoreText}</span>}
            <PillButton
              size='sm'
              selected={filterState.scoreUnset}
              onClick={() => updateFilter({ scoreUnset: !filterState.scoreUnset })}
            >
              未設定
            </PillButton>
          </div>
        }
      >
        <FilterScoreSection draft={filterState} onSelect={handleScoreSelect} />
      </ControlField>
      <ControlField label={PROGRESS_LABEL} testId='filter-section-progress'>
        <FilterPillSection
          items={PROGRESS_ITEMS}
          selectedIds={filterState.progress}
          onToggle={(id) => toggleArray('progress', id as (typeof filterState.progress)[number])}
        />
      </ControlField>
    </ControlGroup>
  );
}
