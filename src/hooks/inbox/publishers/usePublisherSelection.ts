import { useCallback, useMemo, useState } from 'react';

/**
 * パブリッシャー一覧の複数選択（削除用）。選択は profileId の集合。
 * 見えなくなった行（絞り込みや取り直しで外れた行）は**導出で**選択から除く
 * （effect で同期しない。内部の集合には残るが、返す値は表示中の行との積）。
 */
export function usePublisherSelection(visibleItems: readonly { profileId: number }[]) {
  const [raw, setRaw] = useState<ReadonlySet<number>>(() => new Set());
  const [explicitMode, setExplicitMode] = useState(false);

  const selectedIds = useMemo(() => {
    const visible = new Set(visibleItems.map((i) => i.profileId));
    return new Set([...raw].filter((id) => visible.has(id)));
  }, [raw, visibleItems]);

  const toggle = useCallback((id: number) => {
    setRaw((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setRaw(new Set(visibleItems.map((i) => i.profileId)));
  }, [visibleItems]);

  const clearSelection = useCallback(() => setRaw(new Set()), []);
  const enter = useCallback(() => setExplicitMode(true), []);
  const exit = useCallback(() => {
    setRaw(new Set());
    setExplicitMode(false);
  }, []);

  return {
    selectedIds,
    selectedCount: selectedIds.size,
    selectionMode: explicitMode || selectedIds.size > 0,
    isSelected: (id: number) => selectedIds.has(id),
    enter,
    exit,
    toggle,
    selectAll,
    clearSelection
  };
}
