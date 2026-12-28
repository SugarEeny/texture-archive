import { useCallback } from 'react';
import { useFilterState } from './useFilterState';
import { nextScoreRange } from '../utils/contentsFilter/scoreRange';
import type { FilterState } from '../types/ui';

type PlatformKind = 'purchase' | 'subscription' | 'social_media';

/**
 * 選択中の作品の種類に対して、そのプラットフォームを押せないか。
 * 「購入」を選んでいる間は全種別のプラットフォームが押せる（サブスク系サイトの買い切りがあるため）
 */
export function isPlatformTypeDisabled(selected: readonly string[], type: PlatformKind): boolean {
  if (selected.length === 0 || selected.includes('purchase')) return false;
  return !selected.includes(type);
}

/**
 * 表示・絞り込みドロワーからフィルタを操作するためのハンドラ束。
 *
 * 旧 useFilterDraft の「変更ハンドラ」部分を引き継いだものだが、下書きを持たず
 * 直接 URL（useFilterState）へ書く。モーダルの「適用」を廃止して即時反映にしたため、
 * 下書きと URL の二重管理が不要になった。
 */
export function useFilterControls() {
  const { filterState, activeFilterCount, setFilter, clearFilter } = useFilterState();

  const toggleArray = useCallback(
    <T>(key: keyof FilterState, value: T) => {
      const current = filterState[key] as T[];
      const next = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];
      setFilter({ [key]: next } as Partial<FilterState>);
    },
    [filterState, setFilter]
  );

  // スコアの範囲クリック。min と max は 1 回の更新で両方書く
  // （setSearchParams の関数更新は同一タックで合成されないため、2 回に分けると片方が失われる）
  const handleScoreSelect = useCallback(
    (v: number) => {
      const next = nextScoreRange({ min: filterState.scoreMin, max: filterState.scoreMax }, v);
      setFilter({ scoreMin: next.min, scoreMax: next.max });
    },
    [filterState.scoreMin, filterState.scoreMax, setFilter]
  );

  const handleTagModeChange = useCallback(
    (mode: 'and' | 'or') => {
      setFilter({ tagMode: mode });
    },
    [setFilter]
  );

  const isPlatformDisabled = useCallback(
    (type: PlatformKind) => isPlatformTypeDisabled(filterState.platformTypes, type),
    [filterState.platformTypes]
  );

  return {
    filterState,
    activeFilterCount,
    updateFilter: setFilter,
    clearFilter,
    toggleArray,
    handleScoreSelect,
    handleTagModeChange,
    isPlatformDisabled
  };
}
