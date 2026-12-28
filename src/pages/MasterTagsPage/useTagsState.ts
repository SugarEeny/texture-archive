import { useState, useMemo, useCallback } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import { useMasterTags } from '@/hooks/useMasterTags';
import { useTableSort } from '@/hooks/useTableSort';
import { useTagCacheInvalidation } from '@/hooks/useTagCacheInvalidation';
import { api, type TagDetail, type TagRemapOp } from '@/services/api';

export type SelectedCategory = number | null | undefined;
/** 成人向けの絞り込み。null は絞らない（FilterSegment の「すべて」と同じ表し方） */
export type AdultFilter = 'yes' | 'no' | null;

export function useTagsState() {
  const {
    categories,
    tags,
    isLoading,
    createTag: createTagBase,
    updateTag: updateTagBase,
    deleteTag: deleteTagBase,
    refresh
  } = useMasterTags();
  const invalidateTagCaches = useTagCacheInvalidation();

  /**
   * タグ本体を書き換える操作の共通後処理。統合・分割ダイアログもここを通す。
   *
   * `useMasterTags` の各操作はページローカル state の再取得まで済ませてから解決するので、
   * その後にアプリ全体のタグキャッシュ（Context / 絞り込み / 作品一覧）を捨てる。
   * 順序を逆にすると一覧の再検証が古いタグマスタを見て二重フェッチになる
   * （`useTagCacheInvalidation` の JSDoc / docs/lessons.md）。
   */
  const runTagMutation = useCallback(
    async (mutate: () => Promise<void>) => {
      await mutate();
      await invalidateTagCaches();
    },
    [invalidateTagCaches]
  );

  const createTag = useCallback(
    (data: Parameters<typeof createTagBase>[0]) => runTagMutation(() => createTagBase(data)),
    [runTagMutation, createTagBase]
  );

  const updateTag = useCallback(
    (
      id: number,
      data: Parameters<typeof updateTagBase>[1],
      image?: Parameters<typeof updateTagBase>[2]
    ) => runTagMutation(() => updateTagBase(id, data, image)),
    [runTagMutation, updateTagBase]
  );

  const deleteTag = useCallback(
    (id: number) => runTagMutation(() => deleteTagBase(id)),
    [runTagMutation, deleteTagBase]
  );

  /** 件数の下見。書き込みが無いのでキャッシュ無効化は通さない */
  const previewTagRemap = useCallback((op: TagRemapOp) => api.previewTagRemap([op]), []);

  /**
   * 統合・分割の適用。`useMasterTags` に相当する操作が無いので API 呼び出しと
   * ページローカル state の再取得をここで組み、他の書き換えと同じ `runTagMutation` へ載せる
   * （キャッシュ無効化は再取得の**後**でなければ一覧が二重フェッチになる）。
   */
  const applyTagRemap = useCallback(
    (op: TagRemapOp) =>
      runTagMutation(async () => {
        await api.applyTagRemap([op]);
        await refresh();
      }),
    [runTagMutation, refresh]
  );

  /**
   * CSV 取り込みの後始末。書き換えの経路は違っても、再取得 → キャッシュ無効化という
   * 順序は他の操作と同じでなければならない（逆順だと一覧が二重フェッチになる）。
   */
  const refreshAfterImport = useCallback(
    () => runTagMutation(() => refresh()),
    [runTagMutation, refresh]
  );

  const [selectedCategory, setSelectedCategory] = useState<SelectedCategory>(undefined);
  const [adultFilter, setAdultFilter] = useState<AdultFilter>(null);
  const [tagSearch, setTagSearch] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isAddTagOpen, setIsAddTagOpen] = useState(false);
  const [remapTagTarget, setRemapTagTarget] = useState<TagDetail | null>(null);

  const filteredTags = useMemo(() => {
    const byCategory =
      selectedCategory === undefined
        ? tags
        : selectedCategory === null
          ? tags.filter((t) => t.categoryId === null)
          : tags.filter((t) => t.categoryId === selectedCategory);
    const byAdult =
      adultFilter === null
        ? byCategory
        : byCategory.filter((t) => t.adult === (adultFilter === 'yes'));
    const q = tagSearch;
    return q ? byAdult.filter((t) => includesMatch(t.name, q)) : byAdult;
  }, [tags, selectedCategory, adultFilter, tagSearch]);

  const { sorted, sortKey, sortDir, toggleSort } = useTableSort(
    filteredTags as unknown as Record<string, unknown>[]
  );

  function getCategoryName(categoryId: number | null) {
    if (categoryId === null) return '未分類';
    return categories.find((c) => c.id === categoryId)?.name ?? '-';
  }

  const categoryLabel =
    selectedCategory === undefined
      ? undefined
      : selectedCategory === null
        ? '未分類'
        : getCategoryName(selectedCategory);
  const adultLabel =
    adultFilter === null ? undefined : adultFilter === 'yes' ? 'R18 のみ' : 'R18 を除く';
  const activeFilterLabel = [categoryLabel, adultLabel].filter(Boolean).join('・') || undefined;

  const clearFilters = useCallback(() => {
    setSelectedCategory(undefined);
    setAdultFilter(null);
  }, []);

  return {
    refreshAfterImport,
    categories,
    tags,
    isLoading,
    createTag,
    updateTag,
    deleteTag,
    previewTagRemap,
    applyTagRemap,
    selectedCategory,
    setSelectedCategory,
    adultFilter,
    setAdultFilter,
    clearFilters,
    tagSearch,
    setTagSearch,
    isFilterOpen,
    setIsFilterOpen,
    isAddTagOpen,
    setIsAddTagOpen,
    remapTagTarget,
    setRemapTagTarget,
    filteredTags,
    sorted,
    sortKey,
    sortDir,
    toggleSort,
    getCategoryName,
    activeFilterLabel
  };
}
