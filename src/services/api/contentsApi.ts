import type {
  Content,
  ContentDetail,
  ContentUpdates,
  ContentDetailBookmark,
  CompletionListResolved,
  ArchiveEntry,
  FilterState
} from '../../types/ui';
import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE, buildContentsQueryParams, toApiError, type ContentsQueryParams } from './http';
import type {
  PaginatedResponse,
  PageAnnotation,
  MomentAnnotation,
  PriceRecord,
  CreatePriceRecordInput,
  SearchSuggestions
} from './types';

export interface ContentsApi {
  getContent: (id: number) => Promise<ContentDetail>;
  /** fileIndex 省略時は全アーカイブ。1 スロットしか要らない画面は必ず指定する（全件は数百 KB〜MB になる） */
  getArchiveEntries: (
    id: number,
    fileIndex?: number
  ) => Promise<{ files: { fileIndex: number; entries: ArchiveEntry[] }[] }>;
  getContents: (params?: ContentsQueryParams) => Promise<PaginatedResponse<Content>>;
  getContentsCount: (params?: {
    searchQuery?: string;
    filters?: FilterState;
    publisherId?: number;
    creatorId?: number;
  }) => Promise<{ count: number }>;
  updateContent: (id: number, updates: ContentUpdates) => Promise<{ success: boolean }>;
  softDeleteContent: (id: number) => Promise<void>;
  softDeleteContents: (ids: number[]) => Promise<void>;
  restoreContent: (id: number) => Promise<void>;
  restoreContents: (ids: number[]) => Promise<void>;
  permanentDeleteContent: (id: number) => Promise<void>;
  permanentDeleteContents: (ids: number[]) => Promise<void>;
  getSearchSuggestions: (q: string) => Promise<SearchSuggestions>;
  getPriceRecords: (contentId: number) => Promise<PriceRecord[]>;
  createPriceRecord: (contentId: number, input: CreatePriceRecordInput) => Promise<PriceRecord>;
  /** 価格記録を1件消す。採録から取り込んだ記録なら、採録の「取り込み済み」の印も外れる */
  deletePriceRecord: (contentId: number, recordId: string) => Promise<void>;
  putProgress: (
    id: number,
    page: number,
    isFinished?: boolean,
    totalLength?: number
  ) => Promise<void>;
  addBookmark: (
    id: number,
    page: number,
    comment?: string,
    positionEnd?: number,
    fileIndex?: number
  ) => Promise<ContentDetailBookmark>;
  /** 曲（ファイル）単体のしおり。同じ曲に既にあればサーバーが既存行を返す（冪等） */
  addTrackBookmark: (id: number, fileIndex: number) => Promise<ContentDetailBookmark>;
  updateBookmark: (
    id: number,
    bookmarkId: number,
    comment: string | null,
    positionEnd?: number | null
  ) => Promise<ContentDetailBookmark>;
  deleteBookmark: (id: number, bookmarkId: number) => Promise<void>;
  // ページ注釈（評価・タグ）
  getPageAnnotations: (id: number) => Promise<PageAnnotation[]>;
  savePageAnnotation: (
    id: number,
    page: number,
    data: { score?: number | null; tags?: { id?: number | null; name?: string }[] }
  ) => Promise<PageAnnotation>;
  // モーメント単位注釈（動画ビューアー用）
  getMomentAnnotations: (id: number) => Promise<MomentAnnotation[]>;
  saveMomentAnnotation: (
    id: number,
    fileIndex: number,
    /** 'file' = 曲単位の注釈（PUT .../:fileIndex/file） */
    positionMs: number | 'file',
    data: { score?: number | null; tags?: { id?: number | null; name?: string }[] }
  ) => Promise<MomentAnnotation>;
  // 読了オーバーレイ用
  getCompletionLists: (id: number) => Promise<{ lists: CompletionListResolved[] }>;
}

export const contentsApi: ContentsApi = {
  getContent: async (id) => {
    const response = await apiFetch(`${API_BASE}/contents/${id}`);
    // 処理中の 409 など、サーバーの文言を詳細ページへそのまま出す
    if (!response.ok) throw await toApiError(response, '作品の取得に失敗しました');
    return response.json();
  },

  getArchiveEntries: async (id, fileIndex) => {
    const query = fileIndex === undefined ? '' : `?fileIndex=${fileIndex}`;
    const response = await apiFetch(`${API_BASE}/contents/${id}/archive-entries${query}`);
    if (!response.ok) throw new Error('アーカイブエントリの取得に失敗しました');
    return response.json();
  },

  getContents: async (params) => {
    const queryParams = buildContentsQueryParams(params);
    const response = await apiFetch(`${API_BASE}/contents?${queryParams.toString()}`);
    return response.json();
  },

  getContentsCount: async (params) => {
    const queryParams = buildContentsQueryParams(params);
    const response = await apiFetch(`${API_BASE}/contents/count?${queryParams.toString()}`);
    return response.json();
  },

  updateContent: async (id, updates) => {
    const response = await apiFetch(`${API_BASE}/contents/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    return response.json();
  },

  softDeleteContent: async (id) => {
    const res = await apiFetch(`${API_BASE}/contents/${id}`, { method: 'DELETE' });
    if (!res.ok) throw await toApiError(res, 'ゴミ箱への移動に失敗しました');
  },

  softDeleteContents: async (ids) => {
    const res = await apiFetch(`${API_BASE}/contents/batch-delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids })
    });
    if (!res.ok) throw await toApiError(res, 'ゴミ箱への移動に失敗しました');
  },

  restoreContent: async (id) => {
    await apiFetch(`${API_BASE}/contents/${id}/restore`, { method: 'PUT' });
  },

  restoreContents: async (ids) => {
    await apiFetch(`${API_BASE}/contents/batch-restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids })
    });
  },

  permanentDeleteContent: async (id) => {
    const res = await apiFetch(`${API_BASE}/contents/${id}/permanent`, { method: 'DELETE' });
    if (!res.ok) throw await toApiError(res, '完全削除に失敗しました');
  },

  permanentDeleteContents: async (ids) => {
    const res = await apiFetch(`${API_BASE}/contents/batch-permanent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids })
    });
    if (!res.ok) throw await toApiError(res, '完全削除に失敗しました');
  },

  getSearchSuggestions: async (q) => {
    const params = new URLSearchParams({ q });
    const response = await apiFetch(`${API_BASE}/search-suggestions?${params.toString()}`);
    return response.json();
  },

  getPriceRecords: async (contentId) => {
    const response = await apiFetch(`${API_BASE}/contents/${contentId}/price-records`);
    return response.json();
  },

  createPriceRecord: async (contentId, input) => {
    const response = await apiFetch(`${API_BASE}/contents/${contentId}/price-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || '価格記録の作成に失敗しました');
    }
    return response.json();
  },

  deletePriceRecord: async (contentId, recordId) => {
    const response = await apiFetch(`${API_BASE}/contents/${contentId}/price-records/${recordId}`, {
      method: 'DELETE'
    });
    if (!response.ok) {
      throw await toApiError(response, '価格記録の削除に失敗しました');
    }
  },

  putProgress: async (id, page, isFinished, totalLength) => {
    const body: { page: number; isFinished?: boolean; totalLength?: number } = { page };
    if (isFinished !== undefined) body.isFinished = isFinished;
    // novel のみ: 抽出テキスト総文字数を write-once で ContentFile.length に反映（進捗%用）
    if (totalLength !== undefined) body.totalLength = totalLength;
    const r = await apiFetch(`${API_BASE}/contents/${id}/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error('進捗の更新に失敗しました');
  },

  addBookmark: async (id, page, comment, positionEnd, fileIndex) => {
    const body: { page: number; comment?: string; positionEnd?: number; fileIndex?: number } = {
      page
    };
    if (comment !== undefined) body.comment = comment;
    if (positionEnd !== undefined) body.positionEnd = positionEnd;
    if (fileIndex !== undefined) body.fileIndex = fileIndex;
    const r = await apiFetch(`${API_BASE}/contents/${id}/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error || 'ブックマークの追加に失敗しました');
    }
    return r.json();
  },

  addTrackBookmark: async (id, fileIndex) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'file', fileIndex })
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error || 'ブックマークの追加に失敗しました');
    }
    return r.json();
  },

  updateBookmark: async (id, bookmarkId, comment, positionEnd) => {
    const body: { comment?: string | null; positionEnd?: number | null } = { comment };
    if (positionEnd !== undefined) body.positionEnd = positionEnd;
    const r = await apiFetch(`${API_BASE}/contents/${id}/bookmarks/${bookmarkId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error('ブックマークの更新に失敗しました');
    return r.json();
  },

  deleteBookmark: async (id, bookmarkId) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/bookmarks/${bookmarkId}`, {
      method: 'DELETE'
    });
    if (!r.ok) throw new Error('ブックマークの削除に失敗しました');
  },

  getPageAnnotations: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/page-annotations`);
    if (!r.ok) throw new Error('ページ注釈の取得に失敗しました');
    return r.json();
  },

  savePageAnnotation: async (id, page, data) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/page-annotations/${page}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error || 'ページ注釈の保存に失敗しました');
    }
    return r.json();
  },

  getMomentAnnotations: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/moment-annotations`);
    if (!r.ok) throw new Error('モーメント注釈の取得に失敗しました');
    return r.json();
  },

  saveMomentAnnotation: async (id, fileIndex, positionMs, data) => {
    const r = await apiFetch(
      `${API_BASE}/contents/${id}/moment-annotations/${fileIndex}/${positionMs}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      }
    );
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error || 'モーメント注釈の保存に失敗しました');
    }
    return r.json();
  },

  getCompletionLists: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/completion-lists`);
    if (!r.ok) throw new Error('読了リストの取得に失敗しました');
    return r.json();
  }
};
