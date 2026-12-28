import { ControlGroup, ControlField } from '../ControlGroup';
import {
  DatePresetPills,
  FilterDateRangeSection,
  FilterPriceSection
} from '../../filter/FilterSections';
import { useAuth } from '@/contexts/AuthContext';
import { NEUTRAL_RELEASE_DATE_LABEL } from '@/utils/releaseDateLabel';
import type { useFilterControls } from '../../../../hooks/useFilterControls';

type Controls = ReturnType<typeof useFilterControls>;
type Props = Pick<Controls, 'filterState' | 'updateFilter'>;

/** 日付・価格: リリース日・購入日・価格（価格は admin のみ） */
export function DatesGroup({ filterState, updateFilter }: Props) {
  const { isAdmin } = useAuth();
  return (
    <ControlGroup title={isAdmin ? '日付・価格' : '日付'}>
      <ControlField label={NEUTRAL_RELEASE_DATE_LABEL} testId='filter-section-releaseDate'>
        <DatePresetPills
          label={NEUTRAL_RELEASE_DATE_LABEL}
          presetKey='releaseDatePreset'
          fromKey='releaseDateFrom'
          toKey='releaseDateTo'
          draft={filterState}
          onUpdate={updateFilter}
        />
        <FilterDateRangeSection
          label={NEUTRAL_RELEASE_DATE_LABEL}
          presetKey='releaseDatePreset'
          fromKey='releaseDateFrom'
          toKey='releaseDateTo'
          draft={filterState}
          onUpdate={updateFilter}
        />
      </ControlField>
      <ControlField label='購入日' testId='filter-section-purchaseDate'>
        <DatePresetPills
          label='購入日'
          presetKey='purchaseDatePreset'
          fromKey='purchaseDateFrom'
          toKey='purchaseDateTo'
          draft={filterState}
          onUpdate={updateFilter}
        />
        <FilterDateRangeSection
          label='購入日'
          presetKey='purchaseDatePreset'
          fromKey='purchaseDateFrom'
          toKey='purchaseDateTo'
          draft={filterState}
          onUpdate={updateFilter}
        />
      </ControlField>
      {/* 購入額は admin のみ。サーバー側でも非 admin の pmin/pmax は無視される */}
      {isAdmin && (
        <ControlField label='価格' testId='filter-section-price'>
          <FilterPriceSection draft={filterState} onUpdate={updateFilter} />
        </ControlField>
      )}
    </ControlGroup>
  );
}
