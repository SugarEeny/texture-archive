import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';
import type { ContentListMeta, ContentListsResponse } from './types';

export interface ContentListPatch {
  name?: string;
  icon?: string;
  isShared?: boolean;
}

export interface ContentListsApi {
  getContentLists: () => Promise<ContentListsResponse>;
  createContentList: (name: string, icon?: string) => Promise<ContentListMeta>;
  updateContentList: (id: number, patch: ContentListPatch) => Promise<ContentListMeta>;
  deleteContentList: (id: number) => Promise<void>;
  /**
   * 1件の付け外し。トグルではなく冪等な PUT / DELETE なので、
   * 連打や複数タブからの操作でも状態が壊れない（favoritesApi と同じ方針）
   */
  setContentListItem: (listId: number, contentId: number, next: boolean) => Promise<void>;
  /** 選択モードからの一括操作 */
  setContentListItems: (
    listId: number,
    contentIds: number[],
    next: boolean
  ) => Promise<{ itemCount: number }>;
}

export const contentListsApi: ContentListsApi = {
  getContentLists: async () => {
    const r = await apiFetch(`${API_BASE}/content-lists`);
    if (!r.ok) throw new Error('マイリストの取得に失敗しました');
    return r.json();
  },

  createContentList: async (name, icon) => {
    const r = await apiFetch(`${API_BASE}/content-lists`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(icon ? { name, icon } : { name })
    });
    if (!r.ok) throw new Error('リストの作成に失敗しました');
    return r.json();
  },

  updateContentList: async (id, patch) => {
    const r = await apiFetch(`${API_BASE}/content-lists/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    });
    if (!r.ok) throw new Error('リストの更新に失敗しました');
    return r.json();
  },

  deleteContentList: async (id) => {
    const r = await apiFetch(`${API_BASE}/content-lists/${id}`, { method: 'DELETE' });
    if (!r.ok) throw new Error('リストの削除に失敗しました');
  },

  setContentListItem: async (listId, contentId, next) => {
    const r = await apiFetch(`${API_BASE}/content-lists/${listId}/items/${contentId}`, {
      method: next ? 'PUT' : 'DELETE'
    });
    if (!r.ok) throw new Error('リストの更新に失敗しました');
  },

  setContentListItems: async (listId, contentIds, next) => {
    const r = await apiFetch(`${API_BASE}/content-lists/${listId}/items`, {
      method: next ? 'PUT' : 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentIds })
    });
    if (!r.ok) throw new Error('リストの更新に失敗しました');
    return r.json();
  }
};
