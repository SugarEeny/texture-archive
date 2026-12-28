import { useCallback, useState } from 'react';
import type { CollectedItem } from '../../services/api/inboxApi';

export interface UseCollectedSelectionReturn {
  selectedIds: Set<number>;
  /** 選択モード中（1件以上選んでいる、または「選択」ボタンで明示的に入った） */
  selectionMode: boolean;
  selectedCount: number;
  isSelected: (id: number) => boolean;
  /** 見出し行の「選択」ボタン。1件も選ばずに選択モードへ入る */
  enterSelectionMode: () => void;
  /** 行のクリック。true を返したら「選択として処理した」＝呼び出し側はカレント行を動かさない */
  handleRowClick: (
    item: CollectedItem,
    index: number,
    allItems: CollectedItem[],
    event: React.MouseEvent
  ) => boolean;
  /** チェックボックスのクリックと space キー */
  toggle: (item: CollectedItem, index: number) => void;
  selectAll: (items: CollectedItem[]) => void;
  clear: () => void;
}

function toggleId(prev: Set<number>, id: number): Set<number> {
  const next = new Set(prev);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

function rangeIds(items: CollectedItem[], from: number, to: number): Set<number> {
  const [start, end] = from <= to ? [from, to] : [to, from];
  return new Set(items.slice(start, end + 1).map((it) => it.id));
}

/**
 * 採録一覧の複数選択（削除用）。`useContentSelection` とは独立（id が number・
 * Context に波及しない小さいフックとして分ける）。
 *
 * `selectionMode` は `selectedIds` から導く派生値。ただし「選択」ボタンで明示的に
 * 入った直後は 0 件でもモードを保つ必要があるため、その分だけ `explicitMode` を
 * 別state に持つ（effect での同期は行わない）
 */
export function useCollectedSelection(): UseCollectedSelectionReturn {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [anchorIndex, setAnchorIndex] = useState<number | null>(null);
  const [explicitMode, setExplicitMode] = useState(false);

  const selectionMode = explicitMode || selectedIds.size > 0;

  const isSelected = useCallback((id: number) => selectedIds.has(id), [selectedIds]);

  const toggle = useCallback((item: CollectedItem, index: number) => {
    setSelectedIds((prev) => toggleId(prev, item.id));
    setAnchorIndex(index);
  }, []);

  const handleRowClick = useCallback(
    (
      item: CollectedItem,
      index: number,
      allItems: CollectedItem[],
      event: React.MouseEvent
    ): boolean => {
      const { metaKey, ctrlKey, shiftKey } = event;

      if (shiftKey) {
        const base = anchorIndex ?? index;
        setSelectedIds((prev) => new Set([...prev, ...rangeIds(allItems, base, index)]));
        setAnchorIndex(index);
        return true;
      }

      if (metaKey || ctrlKey) {
        setSelectedIds((prev) => toggleId(prev, item.id));
        setAnchorIndex(index);
        return true;
      }

      if (selectionMode) {
        setSelectedIds((prev) => toggleId(prev, item.id));
        setAnchorIndex(index);
        return true;
      }

      return false;
    },
    [anchorIndex, selectionMode]
  );

  const enterSelectionMode = useCallback(() => setExplicitMode(true), []);

  const selectAll = useCallback((items: CollectedItem[]) => {
    setSelectedIds(new Set(items.map((it) => it.id)));
  }, []);

  const clear = useCallback(() => {
    setSelectedIds(new Set());
    setAnchorIndex(null);
    setExplicitMode(false);
  }, []);

  return {
    selectedIds,
    selectionMode,
    selectedCount: selectedIds.size,
    isSelected,
    enterSelectionMode,
    handleRowClick,
    toggle,
    selectAll,
    clear
  };
}
