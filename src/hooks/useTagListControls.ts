import { useMemo, useState } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import { useTableSort } from './useTableSort';
import type { TagOverviewItem } from '../services/api';

/** カテゴリ絞り込み。undefined = すべて / null = 未分類 / number = そのカテゴリ */
export type TagCategoryFilter = number | null | undefined;

/**
 * タグ一覧（閲覧用 /tags）の検索・カテゴリ絞り込み・並べ替え。
 * 並べ替えキーは `title`（名前順）と `contentCount`（作品数順）。
 * カテゴリ別の件数は検索や絞り込みに左右されない（チップは「全体の内訳」を示す）。
 */
export function useTagListControls(tags: TagOverviewItem[]) {
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<TagCategoryFilter>(undefined);

  const counts = useMemo(() => {
    const map = new Map<number | null, number>();
    for (const t of tags) map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + 1);
    return map;
  }, [tags]);

  const filtered = useMemo(() => {
    const q = search.trim();
    return tags.filter(
      (t) => (categoryId === undefined || t.categoryId === categoryId) && includesMatch(t.title, q)
    );
  }, [tags, search, categoryId]);

  const { sorted, sortKey, sortDir, toggleSort } = useTableSort(
    filtered as unknown as Record<string, unknown>[]
  );

  // スクロール位置を覚えるのは既定状態（絞り込みなし・ソートなし）のときだけ（理由は usePeopleListControls）
  const storageKey = !search && categoryId === undefined && !sortKey ? 'tags' : undefined;

  return {
    search,
    setSearch,
    categoryId,
    setCategoryId,
    counts,
    total: tags.length,
    rows: sorted as unknown as TagOverviewItem[],
    sortKey: sortKey as string | null,
    sortDir,
    toggleSort: toggleSort as (key: string) => void,
    storageKey
  };
}
