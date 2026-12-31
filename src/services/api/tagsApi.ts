import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import type { TagCategory, TagCategoryWithCount, TagSuggestion, TagDetail } from './types';

/** 作成・更新で共通のタグ属性（`aliases` は未指定の意味が操作ごとに違うので各型で持つ） */
interface TagInputCommon {
  categoryId?: number | null;
  primaryParentId?: number | null;
  parentIds?: number[];
  /** 成人向け。**省略すると現状維持**（更新）/ false 扱い（作成） */
  adult?: boolean;
}

export interface UpdateTagInput extends TagInputCommon {
  title?: string;
  /**
   * 別名の全置き換え。**キーごと省略すると既存の別名に触らない**（空配列は「全消し」）。
   * 触っていないのに `[]` を送ると既存の別名が消えるため、既定値を挟まず未指定のまま通すこと。
   */
  aliases?: string[];
}

/** カテゴリーの作成・更新で送るもの */
export interface TagCategoryInput {
  name: string;
  /** 衣装など、`キャラA(制服)` の括弧の中に来たら、キャラと分けて付けるカテゴリーか */
  autoSplit: boolean;
}

export interface CreateTagInput extends TagInputCommon {
  name: string;
  /**
   * 作成時の別名。**未指定はサーバーが空扱いにする**。
   * 既存の別名という概念が無いので、更新側の「未指定 = 現状維持」とは意味が違う。
   */
  aliases?: string[];
}

/**
 * タグの統合・分割の写像1件。**統合と分割は同じ操作**で、
 * `toTagIds` が1件なら統合、2件以上なら分割になる（分割先に既存タグを選べば統合を兼ねる）。
 */
export interface TagRemapOp {
  fromTagId: number;
  /** 引き継ぎ先（1〜20件） */
  toTagIds: number[];
  /** 階層・親子関係の引き継ぎ先。省略時はサーバーが `toTagIds[0]` を使う */
  primaryToTagId?: number;
  /** 元タグ名を引き継ぎ先の別名として残すか（サーバー既定 true） */
  keepAlias?: boolean;
  /** 追加で登録する別名（サーバー既定 []） */
  extraAliases?: string[];
}

/** 引き継ぎ先ごとの内訳。注釈 = ページ単位で付いたタグ */
export interface TagRemapPreviewTarget {
  toTagId: number;
  /** 引き継ぎ先へ新しく増える作品付与の行数 */
  moved: number;
  /** 引き継ぎ先に既に付いていて重複として捨てられる行数 */
  merged: number;
  annotationMoved: number;
  annotationMerged: number;
}

export interface TagRemapPreviewOp {
  fromTagId: number;
  fromTitle: string;
  assignmentCount: number;
  annotationCount: number;
  targets: TagRemapPreviewTarget[];
  totalMoved: number;
  totalMerged: number;
}

export interface TagRemapAppliedOp {
  fromTagId: number;
  movedAssignments: number;
  mergedAssignments: number;
  movedAnnotations: number;
  mergedAnnotations: number;
}

/**
 * 合計は下見・適用で同じ意味。**`totalMoved` だけを見せない** —
 * 統合で行数が減ったときにユーザーが「作品が消えた」と誤解するため、
 * 捨てられる重複（`totalMerged`）と必ず並べて出す。
 */
interface TagRemapTotals {
  totalMoved: number;
  totalMerged: number;
}

export interface TagRemapPreview extends TagRemapTotals {
  ops: TagRemapPreviewOp[];
}

export interface TagRemapResult extends TagRemapTotals {
  ops: TagRemapAppliedOp[];
}

export interface TagsApi {
  getTagCategories: () => Promise<TagCategory[]>;
  getTagSuggestions: (params: {
    currentTags: string[];
    q?: string;
    categoryId?: number | null;
  }) => Promise<TagSuggestion[]>;
  getAllTags: () => Promise<TagSuggestion[]>;
  createTag: (params: CreateTagInput) => Promise<{
    id: number;
    name: string;
    categoryId: number | null;
    primaryParentId: number | null;
  }>;
  getTagCategoriesWithCount: () => Promise<TagCategoryWithCount[]>;
  createTagCategory: (data: TagCategoryInput) => Promise<TagCategoryWithCount>;
  updateTagCategory: (id: number, data: TagCategoryInput) => Promise<void>;
  deleteTagCategory: (id: number) => Promise<void>;
  getAllTagsWithDetails: () => Promise<TagDetail[]>;
  updateTag: (id: number, data: UpdateTagInput) => Promise<void>;
  deleteTag: (id: number) => Promise<void>;
  /** 件数の下見。書き込みは一切しない（undo が無いので実行前に必ず通す） */
  previewTagRemap: (ops: TagRemapOp[]) => Promise<TagRemapPreview>;
  applyTagRemap: (ops: TagRemapOp[]) => Promise<TagRemapResult>;
}

export const tagsApi: TagsApi = {
  getTagCategories: async () => {
    const response = await apiFetch(`${API_BASE}/tag-categories`);
    if (!response.ok) throw new Error('カテゴリー一覧の取得に失敗しました');
    return response.json();
  },

  getAllTags: async () => {
    const response = await apiFetch(`${API_BASE}/tags`);
    if (!response.ok) throw new Error('タグ一覧の取得に失敗しました');
    return response.json();
  },

  getTagSuggestions: async ({ currentTags, q, categoryId }) => {
    const params = new URLSearchParams();
    if (currentTags.length > 0) params.set('tags', currentTags.join(','));
    if (q) params.set('q', q);
    if (categoryId !== undefined)
      params.set('categoryId', categoryId === null ? '0' : String(categoryId));
    const response = await apiFetch(`${API_BASE}/tag-suggestions?${params.toString()}`);
    return response.json();
  },

  createTag: async ({ name, categoryId, parentIds, primaryParentId, aliases, adult }) => {
    const response = await apiFetch(`${API_BASE}/tags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        categoryId: categoryId ?? null,
        parentIds: parentIds ?? [],
        primaryParentId: primaryParentId ?? null,
        // 未指定はサーバーが空扱いにするので、既定値を挟まずそのまま通す
        aliases,
        adult
      })
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'タグの作成に失敗しました');
    }
    return response.json();
  },

  getTagCategoriesWithCount: async (): Promise<TagCategoryWithCount[]> => {
    const response = await apiFetch(`${API_BASE}/tag-categories`);
    if (!response.ok) throw new Error('カテゴリー一覧の取得に失敗しました');
    return response.json();
  },

  createTagCategory: async (data: TagCategoryInput): Promise<TagCategoryWithCount> => {
    const response = await apiFetch(`${API_BASE}/tag-categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'カテゴリーの作成に失敗しました');
    }
    return response.json();
  },

  updateTagCategory: async (id: number, data: TagCategoryInput): Promise<void> => {
    const response = await apiFetch(`${API_BASE}/tag-categories/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'カテゴリーの更新に失敗しました');
    }
  },

  deleteTagCategory: async (id: number): Promise<void> => {
    const response = await apiFetch(`${API_BASE}/tag-categories/${id}`, { method: 'DELETE' });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'カテゴリーの削除に失敗しました');
    }
  },

  getAllTagsWithDetails: async (): Promise<TagDetail[]> => {
    const response = await apiFetch(`${API_BASE}/tags`);
    if (!response.ok) throw new Error('タグ一覧の取得に失敗しました');
    return response.json();
  },

  updateTag: async (id: number, data: UpdateTagInput): Promise<void> => {
    const response = await apiFetch(`${API_BASE}/tags/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'タグの更新に失敗しました');
    }
  },

  deleteTag: async (id: number): Promise<void> => {
    const response = await apiFetch(`${API_BASE}/tags/${id}`, { method: 'DELETE' });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'タグの削除に失敗しました');
    }
  },

  previewTagRemap: async (ops: TagRemapOp[]): Promise<TagRemapPreview> => {
    const response = await apiFetch(`${API_BASE}/tags/remap/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ops })
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'タグの統合・分割の下見に失敗しました');
    }
    return response.json();
  },

  applyTagRemap: async (ops: TagRemapOp[]): Promise<TagRemapResult> => {
    const response = await apiFetch(`${API_BASE}/tags/remap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ops })
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'タグの統合・分割に失敗しました');
    }
    return response.json();
  }
};
