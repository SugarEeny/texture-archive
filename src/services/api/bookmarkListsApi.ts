import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type {
  BookmarkListDto,
  BookmarkListDetail,
  BookmarkListItemMeta,
  BookmarkListPatch
} from '../../types/bookmarkList';

/** 小説の写し（抜粋・章名）の再計算結果 1 件 */
export interface BookmarkListExcerptSyncItem {
  bookmarkId: number;
  excerpt: string;
  chapterTitle: string | null;
}

/**
 * ブックマークリストの API クライアント。
 * 項目の付け外しは冪等な PUT / DELETE（トグルにしない。playlistsApi と同じ方針）。
 */
export interface BookmarkListsApi {
  getBookmarkLists: () => Promise<BookmarkListDto[]>;
  getBookmarkList: (id: number) => Promise<BookmarkListDetail>;
  createBookmarkList: (name: string, icon?: string, isShared?: boolean) => Promise<BookmarkListDto>;
  updateBookmarkList: (id: number, patch: BookmarkListPatch) => Promise<BookmarkListDto>;
  deleteBookmarkList: (id: number) => Promise<void>;
  /** サイドバーの並べ替え。他人の id が混ざってもサーバが自分の分だけ反映する */
  reorderBookmarkLists: (ids: number[]) => Promise<void>;
  /** 1 件のブックマークが入っているリストの id（自分のリストだけ） */
  getBookmarkListMemberships: (bookmarkId: number) => Promise<number[]>;
  /** 末尾へ追加。既に入っていれば何もしない（冪等） */
  addBookmarkListItem: (
    id: number,
    bookmarkId: number,
    meta?: BookmarkListItemMeta
  ) => Promise<{ itemCount: number }>;
  removeBookmarkListItem: (id: number, bookmarkId: number) => Promise<{ itemCount: number }>;
  reorderBookmarkListItems: (id: number, bookmarkIds: number[]) => Promise<void>;
  /** 小説を開いた持ち主の、自分のブックマークの写しを本文に合わせ直す。変わった項目の数を返す */
  syncBookmarkListExcerpts: (
    contentId: number,
    items: BookmarkListExcerptSyncItem[]
  ) => Promise<{ updated: number }>;
}

const json = (body: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export const bookmarkListsApi: BookmarkListsApi = {
  getBookmarkLists: async () => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists`);
    if (!r.ok) throw new Error('ブックマークリストの取得に失敗しました');
    return r.json();
  },

  getBookmarkList: async (id) => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists/${id}`);
    if (!r.ok) throw await toApiError(r, 'ブックマークリストの取得に失敗しました');
    return r.json();
  },

  createBookmarkList: async (name, icon, isShared) => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists`, {
      method: 'POST',
      ...json({ name, ...(icon ? { icon } : {}), ...(isShared !== undefined ? { isShared } : {}) })
    });
    if (!r.ok) throw new Error('ブックマークリストの作成に失敗しました');
    return r.json();
  },

  updateBookmarkList: async (id, patch) => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists/${id}`, {
      method: 'PATCH',
      ...json(patch)
    });
    if (!r.ok) throw new Error('ブックマークリストの更新に失敗しました');
    return r.json();
  },

  deleteBookmarkList: async (id) => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists/${id}`, { method: 'DELETE' });
    if (!r.ok) throw new Error('ブックマークリストの削除に失敗しました');
  },

  reorderBookmarkLists: async (ids) => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists/order`, {
      method: 'PUT',
      ...json({ ids })
    });
    if (!r.ok) throw new Error('並び順の保存に失敗しました');
  },

  getBookmarkListMemberships: async (bookmarkId) => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists/memberships/${bookmarkId}`);
    if (!r.ok) throw new Error('所属リストの取得に失敗しました');
    const body: { listIds: number[] } = await r.json();
    return body.listIds;
  },

  addBookmarkListItem: async (id, bookmarkId, meta) => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists/${id}/items/${bookmarkId}`, {
      method: 'PUT',
      ...json(meta ?? {})
    });
    if (!r.ok) throw await toApiError(r, 'ブックマークリストへの追加に失敗しました');
    return r.json();
  },

  removeBookmarkListItem: async (id, bookmarkId) => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists/${id}/items/${bookmarkId}`, {
      method: 'DELETE'
    });
    if (!r.ok) throw new Error('ブックマークリストからの削除に失敗しました');
    return r.json();
  },

  reorderBookmarkListItems: async (id, bookmarkIds) => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists/${id}/reorder`, {
      method: 'PUT',
      ...json({ bookmarkIds })
    });
    if (!r.ok) throw new Error('並び順の保存に失敗しました');
  },

  syncBookmarkListExcerpts: async (contentId, items) => {
    const r = await apiFetch(`${API_BASE}/bookmark-lists/excerpts`, {
      method: 'PUT',
      ...json({ contentId, items })
    });
    if (!r.ok) throw await toApiError(r, '抜粋の同期に失敗しました');
    return r.json();
  }
};
