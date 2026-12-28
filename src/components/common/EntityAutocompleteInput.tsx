import { useCallback, useMemo } from 'react';
import { Input } from '@/components/ui/input';
import { EntitySuggestionList } from '@/components/entity-picker/EntitySuggestionList';
import { rankEntitySuggestions, type RankedSuggestion } from '@/utils/entitySuggestions';
import type { EntitySuggestionItem } from '@/services/api/types';
import { useAutocomplete, type AutocompleteFilter } from '../../hooks/useAutocomplete';
import type { EntityPickerKind } from '@/utils/entityPickerOverviewCache';

interface EntityAutocompleteInputProps {
  kind: EntityPickerKind;
  /** 入力中のテキスト */
  value: string;
  /** テキストが変わったとき。呼び出し側はここで id を捨てる */
  onChange: (value: string) => void;
  /** 候補から選んだとき。id が確定している */
  onSelectEntity: (person: EntitySuggestionItem) => void;
  /** 候補の母集団 */
  entities: readonly EntitySuggestionItem[];
  /** 選択中の作品形式。'' なら総件数で並ぶ */
  contentTypeId: string;
  /** 区切り見出し。例「漫画での実績なし」 */
  boundaryLabel?: string;
  placeholder?: string;
  maxItems?: number;
  id?: string;
  className?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  disabled?: boolean;
}

/**
 * 人物（作者 / 出版社）候補用のオートコンプリート。文字列候補用の `AutocompleteInput` と対になる。
 * 候補の型は `RankedSuggestion` にしてある: `EntitySuggestionList` が件数・区切り判定込みの
 * この型を要求するので、`useAutocomplete` の `filtered` をそのままリストへ渡せる（キーボードの
 * activeIndex と描画行の index が定義上ずれない）。母集団もクエリ空でランク付けして揃える。
 */
export function EntityAutocompleteInput({
  kind,
  value,
  onChange,
  onSelectEntity,
  entities,
  contentTypeId,
  boundaryLabel,
  placeholder,
  maxItems = 10,
  id,
  className,
  onKeyDown,
  disabled
}: EntityAutocompleteInputProps) {
  const rankedPeople = useMemo(
    () => rankEntitySuggestions(entities, { query: '', contentTypeId }),
    [entities, contentTypeId]
  );

  const filterRanked = useCallback<AutocompleteFilter<RankedSuggestion>>(
    (candidates, query, limit) =>
      // 絞り込んでから件数で切る（rankEntitySuggestions が並べ替え後に limit を適用する）
      rankEntitySuggestions(
        candidates.map((c) => c.person),
        { query, contentTypeId, limit }
      ),
    [contentTypeId]
  );

  const handleSelect = useCallback(
    (item: RankedSuggestion) => onSelectEntity(item.person),
    [onSelectEntity]
  );

  const ac = useAutocomplete<RankedSuggestion>({
    suggestions: rankedPeople,
    value,
    onSelect: handleSelect,
    maxItems,
    filter: filterRanked
  });
  const { handleKeyDown, open } = ac;

  const mergedKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      handleKeyDown(e);
      if (!e.defaultPrevented) onKeyDown?.(e);
    },
    [handleKeyDown, onKeyDown]
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onChange(e.target.value);
      open();
    },
    [onChange, open]
  );

  return (
    <div className='relative'>
      <Input
        id={id}
        value={value}
        onChange={handleChange}
        onFocus={ac.open}
        onBlur={ac.close}
        onKeyDown={mergedKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete='off'
        className={className}
      />
      {ac.isOpen && (
        <EntitySuggestionList
          kind={kind}
          items={ac.filtered}
          activeIndex={ac.activeIndex}
          onSelect={ac.selectItem}
          onActiveIndexChange={ac.setActiveIndex}
          boundaryLabel={boundaryLabel}
          className='absolute z-50 top-full left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-xl border border-border bg-popover px-1 shadow-overlay'
        />
      )}
    </div>
  );
}
