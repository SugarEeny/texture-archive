import { useCallback, useState } from 'react';
import type { TagCategoryInput } from '@/services/api';
import { includesMatch } from '@/utils/kanaMatch';
import { matchesRecordId } from '@/utils/masterListFilter';
import { useMasterTags } from '@/hooks/useMasterTags';
import { useTagCacheInvalidation } from '@/hooks/useTagCacheInvalidation';
import { useTableSort } from '@/hooks/useTableSort';

export function useTagCategoriesState() {
  const {
    categories,
    isLoading,
    createCategory: createCategoryBase,
    updateCategory: updateCategoryBase,
    deleteCategory: deleteCategoryBase,
    refresh
  } = useMasterTags();
  const invalidateTagCaches = useTagCacheInvalidation();

  /**
   * カテゴリーを書き換える操作の共通後処理。カテゴリー名はタグの取り込み・作品の追加画面・絞り込みにも
   * 出るので、**この画面の再取得の後に**アプリ全体のタグキャッシュを捨てる（逆順だと二重フェッチになる）。
   */
  const runCategoryMutation = useCallback(
    async (mutate: () => Promise<void>) => {
      await mutate();
      await invalidateTagCaches();
    },
    [invalidateTagCaches]
  );
  const createCategory = useCallback(
    (data: TagCategoryInput) => runCategoryMutation(() => createCategoryBase(data)),
    [runCategoryMutation, createCategoryBase]
  );
  const updateCategory = useCallback(
    (id: number, data: TagCategoryInput) => runCategoryMutation(() => updateCategoryBase(id, data)),
    [runCategoryMutation, updateCategoryBase]
  );
  const deleteCategory = useCallback(
    (id: number) => runCategoryMutation(() => deleteCategoryBase(id)),
    [runCategoryMutation, deleteCategoryBase]
  );
  const refreshAfterImport = useCallback(
    () => runCategoryMutation(refresh),
    [runCategoryMutation, refresh]
  );
  const [categorySearch, setCategorySearch] = useState('');
  const [isAddCatOpen, setIsAddCatOpen] = useState(false);

  const filteredCategories = categories.filter(
    (c) => includesMatch(c.name, categorySearch) || matchesRecordId(c.id, categorySearch)
  );

  const { sorted, sortKey, sortDir, setSort } = useTableSort(
    filteredCategories as unknown as Record<string, unknown>[]
  );

  return {
    refreshAfterImport,
    categories,
    filteredCategories,
    csvSelection: categorySearch
      ? { ids: filteredCategories.map((c) => c.id), total: categories.length }
      : undefined,
    sorted,
    sortKey,
    sortDir,
    setSort,
    isLoading,
    createCategory,
    updateCategory,
    deleteCategory,
    categorySearch,
    setCategorySearch,
    isAddCatOpen,
    setIsAddCatOpen
  };
}
