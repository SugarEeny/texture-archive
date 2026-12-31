import { useCallback, useMemo, useState } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import type { TagCategoryItem } from '@/components/common/TagCategoryBrowser';
import type { TagCategory, TagSuggestion } from '@/services/api';
import { useOrderedTags } from './useOrderedTags';

/**
 * 新規タグ作成ダイアログの親タグ欄の状態（カテゴリ・文字での絞り込みと、選んだ親タグ）。
 * 候補の並びと別名の扱いは作品追加画面のタグ欄（useTagForm）に揃える。
 */
export function useParentTagPicker(allTags: TagSuggestion[], categories: TagCategory[]) {
  const [parents, setParents] = useState<TagSuggestion[]>([]);
  const [filterText, setFilterText] = useState('');
  // undefined = 「全て」、null = 「未分類」
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null | undefined>(
    undefined
  );

  const categoryItems = useMemo<TagCategoryItem[]>(
    () => [
      { id: undefined, name: '全て' },
      { id: null, name: '未分類' },
      ...categories.map((c) => ({ id: c.id, name: c.name }))
    ],
    [categories]
  );

  const orderedTags = useOrderedTags(allTags);
  const suggestions = useMemo(() => {
    const parentIds = new Set(parents.map((t) => t.id));
    const q = filterText.trim();
    return orderedTags
      .filter((t) => !parentIds.has(t.id))
      .filter((t) => selectedCategoryId === undefined || t.categoryId === selectedCategoryId)
      .filter((t) => !q || includesMatch(t.name, q) || t.aliases.some((a) => includesMatch(a, q)));
  }, [orderedTags, parents, filterText, selectedCategoryId]);

  const addParent = useCallback((tag: TagSuggestion) => {
    setParents((prev) => (prev.some((t) => t.id === tag.id) ? prev : [...prev, tag]));
    setFilterText('');
  }, []);

  const removeParent = useCallback((index: number) => {
    setParents((prev) => prev.filter((_, i) => i !== index));
  }, []);

  return {
    parents,
    suggestions,
    categoryItems,
    selectedCategoryId,
    setSelectedCategoryId,
    filterText,
    setFilterText,
    addParent,
    removeParent
  };
}
