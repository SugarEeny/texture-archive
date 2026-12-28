/**
 * 責務: ギャラリー「属性」タブでのページ複数選択（トグル・全選択・クリア・範囲選択・
 *       複数ページの一括付け外し）を持つ
 * 利用元: ViewerAttributeListBody
 * 依存: なし（React state のみ）
 * 注意: 選択は属性タブの中身と共に unmount で消える前提。totalPages が変わっても既存の選択は
 *       刈らない（タブ切替・ギャラリーを閉じると消えるので不要）。
 *       `setMany` は toggle と同じくクランプしない（呼び出し側が有効なページ番号を渡す契約。
 *       スイープ選択と適用後の解除が使う）。変化が無ければ同じ Set 参照を返し再レンダーを
 *       起こさない — スイープ中はセルを跨ぐたびに呼ばれるため。
 */
import { useState, useCallback, useMemo } from 'react';

export interface PageSelection {
  selected: ReadonlySet<number>;
  count: number;
  isSelected: (page: number) => boolean;
  toggle: (page: number) => void;
  selectAll: () => void;
  clear: () => void;
  selectRange: (from: number, to: number) => void;
  /** 複数ページをまとめて選択（true）/ 解除（false）する。他のページには触れない */
  setMany: (pages: Iterable<number>, selected: boolean) => void;
}

export function usePageSelection(totalPages: number): PageSelection {
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());

  const isSelected = useCallback((page: number) => selected.has(page), [selected]);

  const toggle = useCallback((page: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(page)) next.delete(page);
      else next.add(page);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelected(new Set(Array.from({ length: totalPages }, (_, i) => i + 1)));
  }, [totalPages]);

  const clear = useCallback(() => {
    setSelected(new Set());
  }, []);

  const setMany = useCallback((pages: Iterable<number>, value: boolean) => {
    setSelected((prev) => {
      let next: Set<number> | null = null;
      for (const p of pages) {
        if (prev.has(p) === value) continue;
        next ??= new Set(prev);
        if (value) next.add(p);
        else next.delete(p);
      }
      return next ?? prev;
    });
  }, []);

  const selectRange = useCallback(
    (from: number, to: number) => {
      const lo = Math.min(from, to);
      const hi = Math.max(from, to);
      const clampedLo = Math.max(1, lo);
      const clampedHi = Math.min(totalPages, hi);
      if (clampedLo > clampedHi) return;
      setMany(
        Array.from({ length: clampedHi - clampedLo + 1 }, (_, i) => clampedLo + i),
        true
      );
    },
    [totalPages, setMany]
  );

  const count = useMemo(() => selected.size, [selected]);

  return { selected, count, isSelected, toggle, selectAll, clear, selectRange, setMany };
}
