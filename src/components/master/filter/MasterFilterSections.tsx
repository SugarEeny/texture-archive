import type { ReactNode } from 'react';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type { UseMasterFilterResult } from '@/hooks/useMasterFilter';
import { mergeSelectedOptions } from '@/utils/masterFilter/masterFilterLabels';
import type {
  MasterFilterDef,
  MasterFilterValues,
  MultiFilterValue
} from '@/utils/masterFilter/types';
import { FilterMultiPills } from './FilterMultiPills';
import { FilterRangeInputs } from './FilterRangeInputs';
import { FilterSegment, type FilterSegmentOption } from './FilterSegment';

interface MasterFilterSectionsProps<T> {
  defs: readonly MasterFilterDef<T>[];
}

type Props<T> = MasterFilterSectionsProps<T> &
  Pick<UseMasterFilterResult<T>, 'values' | 'setValue' | 'toggleMulti'>;

/** アートボードの `.f-section`（区切り線 + 上下 padding）を再現するラッパ */
function SectionWrap({ between, children }: { between?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'border-t border-border py-3.5 first:border-t-0 first:pt-0',
        between && 'flex items-center justify-between gap-3'
      )}
    >
      {children}
    </div>
  );
}

/** ドロワー本体に並べる絞り込みセクション群。defs の順に kind ごとの入力部品を描く */
export function MasterFilterSections<T>({ defs, values, setValue, toggleMulti }: Props<T>) {
  return (
    <div>
      {defs.map((def) => (
        <FilterSectionItem
          key={def.key}
          def={def}
          values={values}
          setValue={setValue}
          toggleMulti={toggleMulti}
        />
      ))}
    </div>
  );
}

function FilterSectionItem<T>({
  def,
  values,
  setValue,
  toggleMulti
}: { def: MasterFilterDef<T>; values: MasterFilterValues } & Pick<
  UseMasterFilterResult<T>,
  'setValue' | 'toggleMulti'
>) {
  const value = values[def.key];
  switch (def.kind) {
    case 'multi': {
      const current: MultiFilterValue =
        value?.kind === 'multi' ? value : { kind: 'multi', ids: [] };
      const { ids, excludeIds, match } = current;
      return (
        <SectionWrap>
          <FilterMultiPills
            label={def.label}
            options={mergeSelectedOptions(def, [...ids, ...(excludeIds ?? [])])}
            selectedIds={ids}
            excludedIds={excludeIds}
            onToggle={(id, mode) => toggleMulti(def.key, id, mode)}
            matchAll={match === 'and'}
            onMatchAllChange={
              def.allowMatchAll
                ? (all) => setValue(def.key, { ...current, match: all ? 'and' : undefined })
                : undefined
            }
            searchable={def.searchable}
            groups={def.groups}
          />
        </SectionWrap>
      );
    }
    case 'presence': {
      const current = value?.kind === 'presence' ? value.value : null;
      const options: FilterSegmentOption[] = [
        { value: null, label: 'すべて' },
        { value: 'yes', label: 'あり' },
        { value: 'no', label: 'なし' }
      ];
      return (
        <SectionWrap between>
          <span className='text-sm text-foreground'>{def.label}</span>
          <FilterSegment
            label={def.label}
            options={options}
            value={current}
            onChange={(v) =>
              setValue(def.key, v === null ? null : { kind: 'presence', value: v as 'yes' | 'no' })
            }
          />
        </SectionWrap>
      );
    }
    case 'choice': {
      const current = value?.kind === 'choice' ? value.value : null;
      const options: FilterSegmentOption[] = [
        { value: null, label: 'すべて' },
        ...def.options.map((option) => ({ value: option.id, label: option.label }))
      ];
      return (
        <SectionWrap between>
          <span className='text-sm text-foreground'>{def.label}</span>
          <FilterSegment
            label={def.label}
            options={options}
            value={current}
            onChange={(v) => setValue(def.key, v === null ? null : { kind: 'choice', value: v })}
          />
        </SectionWrap>
      );
    }
    case 'range': {
      const min = value?.kind === 'range' ? value.min : null;
      const max = value?.kind === 'range' ? value.max : null;
      return (
        <SectionWrap>
          <FilterRangeInputs
            label={def.label}
            unit={def.unit}
            min={min}
            max={max}
            onChange={(nextMin, nextMax) =>
              setValue(def.key, { kind: 'range', min: nextMin, max: nextMax })
            }
          />
        </SectionWrap>
      );
    }
    case 'only': {
      const checked = value?.kind === 'only';
      return (
        <SectionWrap between>
          <span className='text-sm text-foreground'>{def.label}</span>
          <Switch
            checked={checked}
            onCheckedChange={(next) => setValue(def.key, next ? { kind: 'only' } : null)}
            aria-label={def.label}
          />
        </SectionWrap>
      );
    }
    default: {
      const _exhaustive: never = def;
      return _exhaustive;
    }
  }
}
