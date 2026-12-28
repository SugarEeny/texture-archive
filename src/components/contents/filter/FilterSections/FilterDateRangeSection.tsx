import { FilterRangeFields } from './FilterRangeFields';
import type { FilterState } from '../../../../types/ui';

export function FilterDateRangeSection({
  label,
  presetKey,
  fromKey,
  toKey,
  draft,
  onUpdate
}: {
  label: string;
  presetKey: 'purchaseDatePreset' | 'releaseDatePreset';
  fromKey: keyof FilterState;
  toKey: keyof FilterState;
  draft: FilterState;
  onUpdate: (partial: Partial<FilterState>) => void;
}) {
  // 印を外すと URL には from/to が無い（印だけ）ので、もう片方の日付も同じ更新で書いて残す
  return (
    <section>
      <FilterRangeFields
        type='date'
        from={{
          'aria-label': `${label}（開始）`,
          value: (draft[fromKey] as string | null) ?? '',
          onChange: (v) =>
            onUpdate({ [presetKey]: null, [fromKey]: v || null, [toKey]: draft[toKey] })
        }}
        to={{
          'aria-label': `${label}（終了）`,
          value: (draft[toKey] as string | null) ?? '',
          onChange: (v) =>
            onUpdate({ [presetKey]: null, [fromKey]: draft[fromKey], [toKey]: v || null })
        }}
      />
    </section>
  );
}
