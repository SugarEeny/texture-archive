import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';
import type { FavoriteKind, FavoritesResponse } from './types';

/** kind → URL セグメント。サーバー側の /favorites/<segment>/:id に対応する */
const SEGMENTS: Record<FavoriteKind, string> = {
  creator: 'creators',
  publisher: 'publishers',
  series: 'series'
};

export interface FavoritesApi {
  getFavorites: () => Promise<FavoritesResponse>;
  /**
   * お気に入りを登録 / 解除する。トグルではなく冪等な PUT / DELETE なので、
   * 連打や複数タブからの操作でも状態が壊れない
   */
  setFavorite: (kind: FavoriteKind, id: number, next: boolean) => Promise<void>;
}

export const favoritesApi: FavoritesApi = {
  getFavorites: async () => {
    const r = await apiFetch(`${API_BASE}/favorites`);
    if (!r.ok) throw new Error('お気に入りの取得に失敗しました');
    return r.json();
  },

  setFavorite: async (kind, id, next) => {
    const r = await apiFetch(`${API_BASE}/favorites/${SEGMENTS[kind]}/${id}`, {
      method: next ? 'PUT' : 'DELETE'
    });
    if (!r.ok) throw new Error('お気に入りの更新に失敗しました');
  }
};
