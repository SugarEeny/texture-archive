/**
 * 責務: ギャラリー「差分」タブでの複数ページ選択（`{contentId, page}` を鍵にしたトグル）
 * 利用元: ViewerDiffGroupSection / 差分タブの束ね（次段）
 * 依存: utils/diffGroups の diffPageKey（キー生成） / types/diffGroups の DiffGroupPageRef
 * 注意: `selectAll` / `selectRange` は持たない（`usePageSelection` と違い、家族全体の
 *       ページ数をクライアントは知らないため「全て」「範囲」という概念自体が無い）。
 *       内部状態は `Map<string, DiffGroupPageRef>` の1つだけにし、鍵集合（selected）と
 *       選択順（refs、Map の挿入順）を同じ Map から導出する。`refs` は PUT の pages に
 *       そのまま渡せる順序。`setMany` は toggle と同じくクランプしない（呼び出し側が
 *       「グループを全部選ぶ」ときに使う）。変化が無ければ同じ Map 参照を返し、
 *       selected/refs の再計算（useMemo）も走らせない。
 */
import { useState, useCallback, useMemo } from 'react';
import { diffPageKey } from '../../utils/diffGroups';
import type { DiffGroupPageRef } from '../../types/diffGroups';

export interface DiffPageSelection {
  selected: ReadonlySet<string>;
  count: number;
  isSelected: (ref: DiffGroupPageRef) => boolean;
  toggle: (ref: DiffGroupPageRef) => void;
  /** 複数ページをまとめて選択（true）/ 解除（false）する。他のページには触れない */
  setMany: (refs: DiffGroupPageRef[], on: boolean) => void;
  clear: () => void;
  /** 選択順（PUT の pages にそのまま渡せる） */
  refs: DiffGroupPageRef[];
}

export function useDiffPageSelection(): DiffPageSelection {
  const [byKey, setByKey] = useState<ReadonlyMap<string, DiffGroupPageRef>>(() => new Map());

  const isSelected = useCallback((ref: DiffGroupPageRef) => byKey.has(diffPageKey(ref)), [byKey]);

  const toggle = useCallback((ref: DiffGroupPageRef) => {
    setByKey((prev) => {
      const key = diffPageKey(ref);
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, ref);
      return next;
    });
  }, []);

  const setMany = useCallback((refs: DiffGroupPageRef[], on: boolean) => {
    setByKey((prev) => {
      let next: Map<string, DiffGroupPageRef> | null = null;
      for (const ref of refs) {
        const key = diffPageKey(ref);
        if (prev.has(key) === on) continue;
        next ??= new Map(prev);
        if (on) next.set(key, ref);
        else next.delete(key);
      }
      return next ?? prev;
    });
  }, []);

  const clear = useCallback(() => {
    setByKey((prev) => (prev.size === 0 ? prev : new Map()));
  }, []);

  const selected = useMemo(() => new Set(byKey.keys()), [byKey]);
  const refs = useMemo(() => [...byKey.values()], [byKey]);

  return { selected, count: byKey.size, isSelected, toggle, setMany, clear, refs };
}
