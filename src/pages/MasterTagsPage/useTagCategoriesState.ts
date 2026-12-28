import { useCallback, useState } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import { useMasterTags } from '@/hooks/useMasterTags';
import { useTagCacheInvalidation } from '@/hooks/useTagCacheInvalidation';
import { useTableSort } from '@/hooks/useTableSort';

export function useTagCategoriesState() {
  const { categories, isLoading, createCategory, updateCategory, deleteCategory, refresh } =
    useMasterTags();
  const invalidateTagCaches = useTagCacheInvalidation();

  /**
   * CSV 取り込みの後始末。カテゴリー名はタグの絞り込み表示にも出るので、
   * **再取得の後に**アプリ全体のタグキャッシュを捨てる（逆順だと二重フェッチになる）。
   */
  const refreshAfterImport = useCallback(async () => {
    await refresh();
    invalidateTagCaches();
  }, [refresh, invalidateTagCaches]);
  const [categorySearch, setCategorySearch] = useState('');
  const [isAddCatOpen, setIsAddCatOpen] = useState(false);

  const filteredCategories = categories.filter((c) => includesMatch(c.name, categorySearch));

  const { sorted, sortKey, sortDir, toggleSort } = useTableSort(
    filteredCategories as unknown as Record<string, unknown>[]
  );

  return {
    refreshAfterImport,
    categories,
    filteredCategories,
    sorted,
    sortKey,
    sortDir,
    toggleSort,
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
