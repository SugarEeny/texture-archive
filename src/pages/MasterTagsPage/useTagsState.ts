import { useState, useMemo, useCallback } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import { matchesRecordId } from '@/utils/masterListFilter';
import { useMasterTags } from '@/hooks/useMasterTags';
import { useMasterFilter } from '@/hooks/useMasterFilter';
import { useTableSort } from '@/hooks/useTableSort';
import { useTagCacheInvalidation } from '@/hooks/useTagCacheInvalidation';
import { api, type TagDetail, type TagRemapOp } from '@/services/api';
import { buildTagFilterDefs } from '@/utils/masterFilter/defs/tagFilters';
import { useTagOrder } from '@/utils/tagOrderSettingStore';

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

  const [tagSearch, setTagSearch] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isAddTagOpen, setIsAddTagOpen] = useState(false);
  const [remapTagTarget, setRemapTagTarget] = useState<TagDetail | null>(null);

  const searched = useMemo(
    () =>
      tagSearch
        ? tags.filter((t) => includesMatch(t.name, tagSearch) || matchesRecordId(t.id, tagSearch))
        : tags,
    [tags, tagSearch]
  );
  const tagOrder = useTagOrder();
  const filterDefs = useMemo(
    () => buildTagFilterDefs(tags, categories, !isLoading, tagOrder),
    [tags, categories, isLoading, tagOrder]
  );
  const filter = useMasterFilter(searched, filterDefs);

  const isNarrowed = tagSearch !== '' || filter.activeCount > 0;
  const { sorted, sortKey, sortDir, setSort } = useTableSort(
    filter.filtered as unknown as Record<string, unknown>[]
  );

  function getCategoryName(categoryId: number | null) {
    if (categoryId === null) return '未分類';
    return categories.find((c) => c.id === categoryId)?.name ?? '-';
  }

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
    tagSearch,
    setTagSearch,
    isFilterOpen,
    setIsFilterOpen,
    isAddTagOpen,
    setIsAddTagOpen,
    remapTagTarget,
    setRemapTagTarget,
    filterDefs,
    filter,
    count: { shown: filter.filtered.length, total: tags.length },
    // 絞り込み・検索をしているときだけ、CSV の書き出しを今の一覧の行に限れる
    csvSelection: isNarrowed
      ? { ids: filter.filtered.map((t) => t.id), total: tags.length }
      : undefined,
    sorted,
    sortKey,
    sortDir,
    setSort,
    getCategoryName
  };
}
