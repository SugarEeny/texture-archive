/**
 * 責務: ギャラリー「ブックマーク」タブの選択状態（選択中の行 id・SP のシートの開閉）。
 *       行を選ぶ / 現在地へ飛ぶ / シートを閉じる、の 3 操作だけを持つ。
 * 利用元: ViewerBookmarkSplit（一覧 + 詳細ペイン / SP のシート）
 * 依存: id を持つ行の配列（ギャラリーは BookmarkEntry、ブックマークリストは独自の行）
 * 注意:
 *   - 保持するのは **id だけ**。`selected` は毎回 entries から引き直す。削除などで行が消えれば
 *     null になり、`sheetOpen` も false 扱いになる。**effect で状態を後片付けしない**
 *     （消えた id を覚えたままでも、同じ id が戻らない限り何も起きない）。
 *   - `select(id, { sheet })` の sheet は呼び出し側が決める（SP で詳細ペインが CSS で隠れて
 *     いるときだけ true）。`jumpTo` は「現在地へ」用で、選ぶだけでシートは開かない。
 *   - シートを閉じても選択は残す（一覧の行が選択色のまま）。
 *   - 開くたび未選択で始まる（タブ / モーダルを閉じると作り直されるため永続化しない）。
 */
import { useCallback, useMemo, useState } from 'react';

export function useBookmarkListSelection<T extends { id: number }>(entries: readonly T[]) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [sheetRequested, setSheetRequested] = useState(false);

  const selected = useMemo(
    () => (selectedId == null ? null : (entries.find((e) => e.id === selectedId) ?? null)),
    [entries, selectedId]
  );

  const select = useCallback((id: number, opts: { sheet: boolean }) => {
    setSelectedId(id);
    setSheetRequested(opts.sheet);
  }, []);

  const jumpTo = useCallback((id: number) => {
    setSelectedId(id);
    setSheetRequested(false);
  }, []);

  const closeSheet = useCallback(() => setSheetRequested(false), []);

  return {
    selected,
    selectedId: selected?.id ?? null,
    sheetOpen: selected != null && sheetRequested,
    select,
    jumpTo,
    closeSheet
  };
}
