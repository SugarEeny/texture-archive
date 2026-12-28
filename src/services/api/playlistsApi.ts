import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';
import type {
  PlaylistDto,
  PlaylistDetail,
  PlaylistItemInput,
  PlaylistPatch
} from '../../types/playlist';

/**
 * プレイリスト（保存された再生キュー）の API クライアント。
 *
 * 項目の付け外しは冪等な PUT / DELETE（トグルにしない）。連打や複数タブからの操作でも
 * 状態が壊れないため — contentListsApi / favoritesApi と同じ方針。
 */
export interface PlaylistsApi {
  getPlaylists: () => Promise<PlaylistDto[]>;
  getPlaylist: (id: number) => Promise<PlaylistDetail>;
  createPlaylist: (name: string, icon?: string) => Promise<PlaylistDto>;
  updatePlaylist: (id: number, patch: PlaylistPatch) => Promise<PlaylistDto>;
  deletePlaylist: (id: number) => Promise<void>;
  /** サイドバーの並べ替え。他人の id が混ざってもサーバが自分の分だけ反映する */
  reorderPlaylists: (ids: number[]) => Promise<void>;
  /** キューのスナップショット保存（全置換）。以後キューを編集してもこちらは変わらない */
  replacePlaylistItems: (id: number, items: PlaylistItemInput[]) => Promise<{ itemCount: number }>;
  /** 末尾へ追加。既に入っているトラックは黙って飛ばす（冪等） */
  addPlaylistItems: (id: number, items: PlaylistItemInput[]) => Promise<{ itemCount: number }>;
  /** 項目1件の削除。ids は PlaylistItem.id（作品 id ではない） */
  removePlaylistItem: (id: number, itemId: number) => Promise<{ itemCount: number }>;
  reorderPlaylistItems: (id: number, itemIds: number[]) => Promise<void>;
}

const json = (body: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export const playlistsApi: PlaylistsApi = {
  getPlaylists: async () => {
    const r = await apiFetch(`${API_BASE}/playlists`);
    if (!r.ok) throw new Error('プレイリストの取得に失敗しました');
    return r.json();
  },

  getPlaylist: async (id) => {
    const r = await apiFetch(`${API_BASE}/playlists/${id}`);
    if (!r.ok) throw new Error('プレイリストの取得に失敗しました');
    return r.json();
  },

  createPlaylist: async (name, icon) => {
    const r = await apiFetch(`${API_BASE}/playlists`, {
      method: 'POST',
      ...json(icon ? { name, icon } : { name })
    });
    if (!r.ok) throw new Error('プレイリストの作成に失敗しました');
    return r.json();
  },

  updatePlaylist: async (id, patch) => {
    const r = await apiFetch(`${API_BASE}/playlists/${id}`, { method: 'PATCH', ...json(patch) });
    if (!r.ok) throw new Error('プレイリストの更新に失敗しました');
    return r.json();
  },

  deletePlaylist: async (id) => {
    const r = await apiFetch(`${API_BASE}/playlists/${id}`, { method: 'DELETE' });
    if (!r.ok) throw new Error('プレイリストの削除に失敗しました');
  },

  reorderPlaylists: async (ids) => {
    const r = await apiFetch(`${API_BASE}/playlists/order`, { method: 'PUT', ...json({ ids }) });
    if (!r.ok) throw new Error('並び順の保存に失敗しました');
  },

  replacePlaylistItems: async (id, items) => {
    const r = await apiFetch(`${API_BASE}/playlists/${id}/items`, {
      method: 'PUT',
      ...json({ items })
    });
    if (!r.ok) throw new Error('プレイリストの保存に失敗しました');
    return r.json();
  },

  addPlaylistItems: async (id, items) => {
    const r = await apiFetch(`${API_BASE}/playlists/${id}/items`, {
      method: 'POST',
      ...json({ items })
    });
    if (!r.ok) throw new Error('プレイリストへの追加に失敗しました');
    return r.json();
  },

  removePlaylistItem: async (id, itemId) => {
    const r = await apiFetch(`${API_BASE}/playlists/${id}/items/${itemId}`, { method: 'DELETE' });
    if (!r.ok) throw new Error('プレイリストからの削除に失敗しました');
    return r.json();
  },

  reorderPlaylistItems: async (id, itemIds) => {
    const r = await apiFetch(`${API_BASE}/playlists/${id}/items/reorder`, {
      method: 'PUT',
      ...json({ ids: itemIds })
    });
    if (!r.ok) throw new Error('並び順の保存に失敗しました');
  }
};
