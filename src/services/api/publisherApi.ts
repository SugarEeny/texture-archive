import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import type { EntityLinkInput, PublisherWithUsage } from './types';

/**
 * パブリッシャーの**マスタ CRUD** 専用。
 * 閲覧向けの overview / profile 取得は `peopleApi.ts` が担当する（別物）。
 */
export interface PublisherApi {
  getPublishers: () => Promise<PublisherWithUsage[]>;
  createPublisher: (data: {
    name: string;
    iconPath?: string | null;
    /** 空・null で消す。省略すると変えない */
    nameReading?: string | null;
    links?: EntityLinkInput[];
    /** 省略すると別名は登録しない */
    aliases?: string[];
  }) => Promise<PublisherWithUsage>;
  updatePublisher: (
    id: number,
    data: {
      name?: string;
      iconPath?: string | null;
      /** 空・null で消す。省略すると変えない */
      nameReading?: string | null;
      links?: EntityLinkInput[];
      /** 省略すると既存の別名は変更されない。配列を渡すと全置換（[] で全消し） */
      aliases?: string[];
    }
  ) => Promise<PublisherWithUsage>;
  deletePublisher: (id: number) => Promise<void>;
  uploadPublisherIcon: (id: number, file: File) => Promise<void>;
}

export const publisherApi: PublisherApi = {
  getPublishers: async () => {
    const response = await apiFetch(`${API_BASE}/publishers`);
    if (!response.ok) throw new Error('パブリッシャー一覧の取得に失敗しました');
    return response.json();
  },

  createPublisher: async (data) => {
    const response = await apiFetch(`${API_BASE}/publishers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'パブリッシャーの作成に失敗しました');
    }
    return response.json();
  },

  updatePublisher: async (id, data) => {
    const response = await apiFetch(`${API_BASE}/publishers/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'パブリッシャーの更新に失敗しました');
    }
    return response.json();
  },

  deletePublisher: async (id) => {
    const response = await apiFetch(`${API_BASE}/publishers/${id}`, { method: 'DELETE' });
    if (!response.ok) {
      // サーバは 409 に usageCount 等を添える。呼び出し側が使えるよう detail に載せる
      const { error, ...detail } = await response.json();
      throw new ApiError(response.status, error || 'パブリッシャーの削除に失敗しました', detail);
    }
  },

  uploadPublisherIcon: async (id, file) => {
    const response = await apiFetch(`${API_BASE}/publishers/${id}/icon`, {
      method: 'POST',
      body: file
    });
    if (!response.ok) throw new Error('アイコンのアップロードに失敗しました');
  }
};
