import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import type { SeriesWithUsage } from './types';

/**
 * シリーズの**マスタ CRUD** 専用。
 * 閲覧向けの overview / profile 取得は `peopleApi.ts` が担当する（別物）。
 */
export interface SeriesApi {
  getSeries: () => Promise<SeriesWithUsage[]>;
  createSeries: (data: {
    title: string;
    /** 省略すると別名は登録しない */
    aliases?: string[];
  }) => Promise<SeriesWithUsage>;
  updateSeries: (
    id: number,
    data: {
      title: string;
      /** 省略すると既存の別名は変更されない。配列を渡すと全置換（[] で全消し） */
      aliases?: string[];
    }
  ) => Promise<SeriesWithUsage>;
  deleteSeries: (id: number) => Promise<void>;
}

export const seriesApi: SeriesApi = {
  getSeries: async () => {
    const response = await apiFetch(`${API_BASE}/series`);
    if (!response.ok) throw new Error('シリーズ一覧の取得に失敗しました');
    return response.json();
  },

  createSeries: async (data) => {
    const response = await apiFetch(`${API_BASE}/series`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'シリーズの作成に失敗しました');
    }
    return response.json();
  },

  updateSeries: async (id, data) => {
    const response = await apiFetch(`${API_BASE}/series/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'シリーズの更新に失敗しました');
    }
    return response.json();
  },

  deleteSeries: async (id) => {
    const response = await apiFetch(`${API_BASE}/series/${id}`, { method: 'DELETE' });
    if (!response.ok) {
      // サーバは 409 に usageCount 等を添える。呼び出し側が使えるよう detail に載せる
      const { error, ...detail } = await response.json();
      throw new ApiError(response.status, error || 'シリーズの削除に失敗しました', detail);
    }
  }
};
