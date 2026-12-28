import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE, toApiError } from './http';

/** 子の記事の作品のメタ更新（PUT /contents/:id の一部）。キー省略 = 変更しない / null = クリア */
export interface ArticleMetaUpdate {
  label?: string | null;
  url?: string | null;
  releaseDate?: string | null;
  releasedAt?: string | null;
}

export interface ArticleVariantInput {
  body: string;
  label?: string | null;
  url?: string | null;
  releaseDate?: string | null;
  releasedAt?: string | null;
  collectedId?: number;
}

/**
 * 記事（Content + article.md）の本文・子の作成・メタ更新・削除。
 * 失敗は ApiError で投げる（保存の失敗の記録が 1 件ずつ要るため）。書き込みは admin 限定。
 */
export interface ArticleBodyApi {
  /** 本文。`.md` がまだ無い（404）なら null */
  getArticleBody: (id: number) => Promise<string | null>;
  /** collectedId: 採録由来の本体の本文。サーバーが出所を覚え、保存後に本文の採録の参照を書き換える */
  saveArticleBody: (id: number, body: string, collectedId?: number) => Promise<void>;
  createArticleVariant: (parentId: number, input: ArticleVariantInput) => Promise<{ id: number }>;
  updateArticleMeta: (id: number, update: ArticleMetaUpdate) => Promise<void>;
  /** 子の記事の作品を完全に消す（本体には使わない） */
  deleteArticleVariant: (id: number) => Promise<void>;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export const articleBodyApi: ArticleBodyApi = {
  getArticleBody: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/document/file?fileIndex=0`);
    if (r.status === 404) return null;
    if (!r.ok) throw new ApiError(r.status, '記事の本文を取得できませんでした');
    return r.text();
  },

  saveArticleBody: async (id, body, collectedId) => {
    const r = await apiFetch(
      `${API_BASE}/contents/${id}/article`,
      jsonInit('PUT', collectedId === undefined ? { body } : { body, collectedId })
    );
    if (!r.ok) throw await toApiError(r, '記事の本文を保存できませんでした');
  },

  createArticleVariant: async (parentId, input) => {
    const r = await apiFetch(
      `${API_BASE}/contents/${parentId}/variants`,
      jsonInit('POST', { contentTypeId: 'article', ...input })
    );
    if (!r.ok) throw await toApiError(r, '記事を作成できませんでした');
    return r.json();
  },

  updateArticleMeta: async (id, update) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}`, jsonInit('PUT', update));
    if (!r.ok) throw await toApiError(r, '記事の情報を更新できませんでした');
  },

  deleteArticleVariant: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/permanent`, { method: 'DELETE' });
    if (!r.ok) throw await toApiError(r, '記事を削除できませんでした');
  }
};
