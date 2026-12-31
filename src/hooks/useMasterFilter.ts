import { useCallback, useMemo, useState } from 'react';
import {
  applyMasterFilters,
  clearFilterChip,
  countActiveFilters,
  setMasterFilterValue,
  toggleMultiFilterId
} from '../utils/masterFilter/applyMasterFilters';
import { buildFilterChips, type FilterChip } from '../utils/masterFilter/masterFilterLabels';
import type {
  MasterFilterDef,
  MasterFilterValue,
  MasterFilterValues,
  MultiFilterMode
} from '../utils/masterFilter/types';

export interface UseMasterFilterResult<T> {
  values: MasterFilterValues;
  filtered: readonly T[];
  activeCount: number;
  chips: FilterChip[];
  setValue(key: string, value: MasterFilterValue | null): void;
  /** mode は候補を足す先（既定は含む）。反対側に入っていれば移す */
  toggleMulti(key: string, id: string, mode?: MultiFilterMode): void;
  /** 適用中チップ 1 件ぶんを外す。multi は exclude に応じて含む・除外の片方だけを消す */
  clear(key: string, exclude?: boolean): void;
  clearAll(): void;
}

/**
 * マスタ管理一覧の複数条件絞り込みの状態と派生値をまとめて持つ。状態は useState のみ
 * （URL には載せない。ページを離れると消えてよい）。items はページ側で検索語を通した後の
 * 配列を渡す想定で、このフックは分母（total）を持たない。
 */
export function useMasterFilter<T>(
  items: readonly T[],
  defs: readonly MasterFilterDef<T>[]
): UseMasterFilterResult<T> {
  const [values, setValues] = useState<MasterFilterValues>({});

  const filtered = useMemo(() => applyMasterFilters(items, defs, values), [items, defs, values]);
  const chips = useMemo(() => buildFilterChips(defs, values), [defs, values]);
  const activeCount = useMemo(() => countActiveFilters(values), [values]);

  const setValue = useCallback((key: string, value: MasterFilterValue | null) => {
    setValues((prev) => setMasterFilterValue(prev, key, value));
  }, []);

  const toggleMulti = useCallback((key: string, id: string, mode: MultiFilterMode = 'include') => {
    setValues((prev) => toggleMultiFilterId(prev, key, id, mode));
  }, []);

  const clear = useCallback((key: string, exclude = false) => {
    setValues((prev) => clearFilterChip(prev, key, exclude));
  }, []);

  const clearAll = useCallback(() => {
    setValues({});
  }, []);

  return { values, filtered, activeCount, chips, setValue, toggleMulti, clear, clearAll };
}
