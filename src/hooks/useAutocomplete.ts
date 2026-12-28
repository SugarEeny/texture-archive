import { useState, useMemo, useEffect, useCallback } from 'react';
import { isImeKeyEvent } from '../utils/imeGuard';
import { includesMatch } from '@/utils/kanaMatch';

/** 候補の絞り込み関数。絞り込んでから maxItems で切る責務を持つ */
export type AutocompleteFilter<T> = (
  suggestions: readonly T[],
  query: string,
  maxItems: number
) => T[];

interface UseAutocompleteOptions<T> {
  suggestions: readonly T[];
  value: string;
  onSelect: (item: T) => void;
  maxItems?: number;
  /**
   * 候補の絞り込み。省略時は文字列の部分一致（大小無視）。
   * 絞り込んでから maxItems で切ること（逆にすると後方の候補が検索から消える）
   */
  filter?: AutocompleteFilter<T>;
}

export interface UseAutocompleteReturn<T = string> {
  isOpen: boolean;
  filtered: T[];
  activeIndex: number;
  open: () => void;
  close: () => void;
  handleKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  selectItem: (item: T) => void;
  setActiveIndex: (idx: number) => void;
}

/**
 * 既定の絞り込み。文字列候補（T = string）専用の実装なので、
 * string 以外が来た場合は型ガードで弾く（呼び出し側が filter を渡すべきケース）。
 */
function defaultFilter<T>(suggestions: readonly T[], query: string, maxItems: number): T[] {
  // 絞り込んでから件数で切る。先に母集団を切ると、そこから漏れた候補は何を打っても出てこない
  const matched = query
    ? suggestions.filter((s) => typeof s === 'string' && includesMatch(s, query))
    : suggestions;
  return matched.slice(0, maxItems);
}

export function useAutocomplete<T = string>({
  suggestions,
  value,
  onSelect,
  maxItems = 8,
  filter
}: UseAutocompleteOptions<T>): UseAutocompleteReturn<T> {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const filtered = useMemo(
    () => (filter ?? defaultFilter)(suggestions, value, maxItems),
    [suggestions, value, maxItems, filter]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 入力変更時の activeIndex リセット
    setActiveIndex(-1);
  }, [value]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 候補ゼロになったら閉じる一方向の調停
    if (filtered.length === 0) setIsOpen(false);
  }, [filtered]);

  const open = useCallback(() => {
    if (filtered.length > 0) setIsOpen(true);
  }, [filtered.length]);

  const close = useCallback(() => {
    setIsOpen(false);
    setActiveIndex(-1);
  }, []);

  const selectItem = useCallback(
    (item: T) => {
      onSelect(item);
      setIsOpen(false);
      setActiveIndex(-1);
    },
    [onSelect]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!isOpen) {
          open();
          return;
        }
        setActiveIndex((prev) => Math.min(prev + 1, filtered.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => Math.max(prev - 1, -1));
      } else if (e.key === 'Enter' && !isImeKeyEvent(e)) {
        if (isOpen && activeIndex >= 0) {
          e.preventDefault();
          selectItem(filtered[activeIndex]);
        }
      } else if (e.key === 'Escape') {
        if (isOpen) {
          e.stopPropagation();
          close();
        }
      } else if (e.key === 'Tab') {
        close();
      }
    },
    [isOpen, activeIndex, filtered, open, close, selectItem]
  );

  return { isOpen, filtered, activeIndex, open, close, handleKeyDown, selectItem, setActiveIndex };
}
