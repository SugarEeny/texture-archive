import { useState, useCallback, useRef, useEffect } from 'react';

export interface HandleCardClickOptions {
  /**
   * 修飾キーなしの素のクリックでも選択トグルにする（ゴミ箱用）。
   *
   * 既定（false）ではクリックが「開く」を意味するため、選択は修飾キーか選択モード中に限る。
   * ゴミ箱には開く先が無いので、最初の1クリックから選択に倒さないと何も起きない。
   */
  alwaysToggle?: boolean;
}

export interface UseContentSelectionReturn {
  selectedIds: Set<string>;
  selectionMode: boolean;
  selectedCount: number;
  selectionModeRef: React.RefObject<boolean>;
  isSelected: (id: string) => boolean;
  handleCardClick: (
    id: string,
    index: number,
    allIds: string[],
    event: React.MouseEvent,
    options?: HandleCardClickOptions
  ) => boolean;
  addToSelection: (id: string) => void;
  removeFromSelection: (id: string) => void;
  clearSelection: () => void;
}

function toggleId(prev: Set<string>, id: string): Set<string> {
  const next = new Set(prev);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

function rangeIds(allIds: string[], from: number, to: number): Set<string> {
  const [start, end] = from <= to ? [from, to] : [to, from];
  return new Set(allIds.slice(start, end + 1));
}

export function useContentSelection(): UseContentSelectionReturn {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);

  // Mutable refs — イベントハンドラから最新値を読むための latest ref（effect で同期）
  const selectedIdsRef = useRef(selectedIds);
  const lastSelectedIndexRef = useRef(lastSelectedIndex);
  const selectionModeRef = useRef(false);
  useEffect(() => {
    selectedIdsRef.current = selectedIds;
    lastSelectedIndexRef.current = lastSelectedIndex;
    selectionModeRef.current = selectionMode;
  });

  // stable — reads from refs instead of closed-over state
  const handleCardClick = useCallback(
    (
      id: string,
      index: number,
      allIds: string[],
      event: React.MouseEvent,
      options?: HandleCardClickOptions
    ): boolean => {
      const { metaKey, ctrlKey, shiftKey } = event;

      if (shiftKey) {
        const base = lastSelectedIndexRef.current ?? index;
        setSelectedIds((prev) => new Set([...prev, ...rangeIds(allIds, base, index)]));
        setLastSelectedIndex(index);
        setSelectionMode(true);
        return true;
      }

      if (options?.alwaysToggle || metaKey || ctrlKey) {
        setSelectedIds((prev) => toggleId(prev, id));
        setLastSelectedIndex(index);
        setSelectionMode(true);
        return true;
      }

      if (selectedIdsRef.current.size > 0 || selectionModeRef.current) {
        setSelectedIds((prev) => toggleId(prev, id));
        setLastSelectedIndex(index);
        return true;
      }

      return false;
    },
    []
  );

  const addToSelection = useCallback((id: string) => {
    setSelectedIds((prev) => new Set([...prev, id]));
    setSelectionMode(true);
  }, []);

  const removeFromSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setLastSelectedIndex(null);
    setSelectionMode(false);
  }, []);

  // stable — reads from ref at call time
  const isSelected = useCallback((id: string) => selectedIdsRef.current.has(id), []);

  return {
    selectedIds,
    selectionMode,
    selectedCount: selectedIds.size,
    selectionModeRef,
    isSelected,
    handleCardClick,
    addToSelection,
    removeFromSelection,
    clearSelection
  };
}
