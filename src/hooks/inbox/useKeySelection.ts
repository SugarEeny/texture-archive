import { useCallback, useMemo, useState } from 'react';

/**
 * 一覧の複数選択。選択は行のキーの集合。
 * 見えなくなった行（絞り込みや取り直しで外れた行）は**導出で**選択から除く
 * （effect で同期しない。内部の集合には残るが、返す値は表示中の行との積）。
 * `visibleKeys` は参照を安定させること。`limit` は「すべて選択」が選ぶ上限（先頭から）
 */
export function useKeySelection<K>(visibleKeys: readonly K[], limit = Infinity) {
  const [raw, setRaw] = useState<ReadonlySet<K>>(() => new Set());
  const [explicitMode, setExplicitMode] = useState(false);

  const selected = useMemo(
    () => new Set(visibleKeys.filter((key) => raw.has(key))),
    [raw, visibleKeys]
  );

  const toggle = useCallback((key: K) => {
    setRaw((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const selectAll = useCallback(
    () => setRaw(new Set(visibleKeys.slice(0, limit))),
    [visibleKeys, limit]
  );
  const clearSelection = useCallback(() => setRaw(new Set()), []);
  const enter = useCallback(() => setExplicitMode(true), []);
  const exit = useCallback(() => {
    setRaw(new Set());
    setExplicitMode(false);
  }, []);

  return {
    selected,
    selectionMode: explicitMode || selected.size > 0,
    enter,
    exit,
    toggle,
    selectAll,
    clearSelection
  };
}
