import { useState, useEffect, useCallback } from 'react';
import {
  api,
  TagCategoryWithCount,
  TagDetail,
  type CreateTagInput,
  type TagCategoryInput,
  type UpdateTagInput
} from '../services/api';
import type { TagImageChange } from './useTagImagePick';

function applyTagImage(id: number, image: TagImageChange): Promise<void> {
  switch (image.kind) {
    case 'file':
      return api.uploadTagIcon(id, image.file);
    case 'content':
      return api.setTagIconFromContent(id, image.contentId);
    case 'clear':
      return api.removeTagIcon(id);
  }
}

interface UseMasterTagsReturn {
  categories: TagCategoryWithCount[];
  tags: TagDetail[];
  isLoading: boolean;
  createCategory: (data: TagCategoryInput) => Promise<void>;
  updateCategory: (id: number, data: TagCategoryInput) => Promise<void>;
  deleteCategory: (id: number) => Promise<void>;
  /** data は API の入力型をそのまま通す（`aliases` 未指定 = 空で作成、を素通しするため） */
  createTag: (data: CreateTagInput) => Promise<void>;
  /**
   * data は API の入力型をそのまま通す（`aliases` 未指定 = 別名に触らない、を素通しするため）。
   * `data` が null なら PUT しない（画像だけの変更）。保存順は PUT → 画像 → 再取得。
   * 画像が失敗しても再取得は行い、他の項目が保存済みなら、その旨を添えて投げる。
   */
  updateTag: (id: number, data: UpdateTagInput | null, image?: TagImageChange) => Promise<void>;
  deleteTag: (id: number) => Promise<void>;
  refresh: () => Promise<void>;
}

export function useMasterTags(): UseMasterTagsReturn {
  const [categories, setCategories] = useState<TagCategoryWithCount[]>([]);
  const [tags, setTags] = useState<TagDetail[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [cats, tagList] = await Promise.all([
        api.getTagCategoriesWithCount(),
        api.getAllTagsWithDetails()
      ]);
      setCategories(cats);
      setTags(tagList);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const createCategory = useCallback(
    async (data: TagCategoryInput) => {
      await api.createTagCategory(data);
      await fetchAll();
    },
    [fetchAll]
  );

  const updateCategory = useCallback(
    async (id: number, data: TagCategoryInput) => {
      await api.updateTagCategory(id, data);
      await fetchAll();
    },
    [fetchAll]
  );

  const deleteCategory = useCallback(
    async (id: number) => {
      await api.deleteTagCategory(id);
      await fetchAll();
    },
    [fetchAll]
  );

  const createTag = useCallback(
    async (data: CreateTagInput) => {
      await api.createTag(data);
      await fetchAll();
    },
    [fetchAll]
  );

  const updateTag = useCallback(
    async (id: number, data: UpdateTagInput | null, image?: TagImageChange) => {
      if (data) await api.updateTag(id, data);
      try {
        if (image) await applyTagImage(id, image);
      } catch (e) {
        // PUT は済んでいるので、一覧は必ず最新へ。エラーには「何が済んだか」を添える
        await fetchAll();
        const reason = e instanceof Error ? e.message : '画像の保存に失敗しました';
        throw new Error(
          data ? `他の項目は保存しました。画像の保存に失敗しました（${reason}）` : reason
        );
      }
      await fetchAll();
    },
    [fetchAll]
  );

  const deleteTag = useCallback(
    async (id: number) => {
      await api.deleteTag(id);
      await fetchAll();
    },
    [fetchAll]
  );

  return {
    categories,
    tags,
    isLoading,
    createCategory,
    updateCategory,
    deleteCategory,
    createTag,
    updateTag,
    deleteTag,
    refresh: fetchAll
  };
}
