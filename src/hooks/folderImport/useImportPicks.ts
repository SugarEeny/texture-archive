import { useCallback, useMemo, useState } from 'react';
import type { FolderImportItemDto, FolderImportRegisterNewInput } from '../../types/folderImport';

export type PickAllKind = 'waiting' | 'none';
type NewCounts = FolderImportRegisterNewInput['expected'];

/** 区分まるごとに入るのは、まだ決めていない件だけ（個別に決めたものを上書きしない） */
export const isInPickAll = (item: FolderImportItemDto, kind: PickAllKind): boolean =>
  item.matchKind === kind && item.decision === 'none';

/** 区分まるごと。読み込んでいない行も含む */
interface PickAll {
  kind: PickAllKind;
  q: string;
  scanId: number | null;
  count: number;
}

export interface ImportPicks {
  count: number;
  /** 選んだ行（区分まるごとのときは空） */
  items: FolderImportItemDto[];
  all: PickAll | null;
  isPicked: (item: FolderImportItemDto) => boolean;
  toggle: (item: FolderImportItemDto) => void;
  pickAll: (all: PickAll) => void;
  clear: () => void;
  /** 新規登録の API に渡す、選び方と区分ごとの件数 */
  toSelection: () => Pick<FolderImportRegisterNewInput, 'selection' | 'expected'>;
}

/** 選んだ行だけの、選び方と区分ごとの件数 */
export function selectionOfItems(
  items: readonly FolderImportItemDto[]
): Pick<FolderImportRegisterNewInput, 'selection' | 'expected'> {
  const expected: NewCounts = {};
  for (const { matchKind } of items) {
    const kind = matchKind as keyof NewCounts;
    expected[kind] = (expected[kind] ?? 0) + 1;
  }
  return { selection: { ids: items.map((item) => item.id) }, expected };
}

/**
 * 責務: 「新規登録へ回す」ために選んだ件を持つ（まだ何も保存しない）
 * 利用元: MatchStep
 * 依存: なし
 * 注意: 絞り込みを変えても、選んだ行は残る。区分まるごとを選んだ後に 1 行を外すと、選択は全部外れる
 *       （読み込んでいない行を 1 件ずつ数えられないため）。
 */
export function useImportPicks(): ImportPicks {
  const [picked, setPicked] = useState<ReadonlyMap<number, FolderImportItemDto>>(new Map());
  const [all, setAll] = useState<PickAll | null>(null);

  const isPicked = useCallback(
    (item: FolderImportItemDto) => (all ? isInPickAll(item, all.kind) : picked.has(item.id)),
    [all, picked]
  );
  const clear = useCallback(() => {
    setAll(null);
    setPicked(new Map());
  }, []);
  const toggle = useCallback(
    (item: FolderImportItemDto) => {
      if (all) {
        clear();
        return;
      }
      setPicked((prev) => {
        const next = new Map(prev);
        if (!next.delete(item.id)) next.set(item.id, item);
        return next;
      });
    },
    [all, clear]
  );
  const pickAll = useCallback((next: PickAll) => {
    setPicked(new Map());
    setAll(next);
  }, []);

  const items = useMemo(() => [...picked.values()], [picked]);
  const toSelection = useCallback(() => {
    if (all) {
      const { kind, q, scanId, count } = all;
      return {
        selection: { kind, q: q || undefined, scanId: scanId ?? undefined },
        expected: { [kind]: count }
      };
    }
    return selectionOfItems(items);
  }, [all, items]);

  return useMemo(
    () => ({
      count: all ? all.count : items.length,
      items,
      all,
      isPicked,
      toggle,
      pickAll,
      clear,
      toSelection
    }),
    [all, items, isPicked, toggle, pickAll, clear, toSelection]
  );
}
