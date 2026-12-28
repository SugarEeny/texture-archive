import { FilterRangeFields } from './FilterRangeFields';
import type { FilterState } from '../../../../types/ui';

export function FilterPriceSection({
  draft,
  onUpdate
}: {
  draft: FilterState;
  onUpdate: (partial: Partial<FilterState>) => void;
}) {
  return (
    <section>
      <FilterRangeFields
        type='number'
        prefix='¥'
        min={0}
        from={{
          id: 'price-min',
          'aria-label': '価格最小',
          value: draft.priceMin == null ? '' : String(draft.priceMin),
          placeholder: '0',
          onChange: (v) => onUpdate({ priceMin: v === '' ? null : Number(v) })
        }}
        to={{
          id: 'price-max',
          'aria-label': '価格最大',
          value: draft.priceMax == null ? '' : String(draft.priceMax),
          placeholder: '上限なし',
          onChange: (v) => onUpdate({ priceMax: v === '' ? null : Number(v) })
        }}
      />
    </section>
  );
}
