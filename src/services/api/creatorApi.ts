import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type { CreatorWithUsage, EntityLinkInput } from './types';

/**
 * クリエイターの**マスタ CRUD** 専用。
 * 閲覧向けの overview / profile 取得は `peopleApi.ts` が担当する（別物）。
 */
export interface CreatorApi {
  getCreators: () => Promise<CreatorWithUsage[]>;
  createCreator: (data: {
    name: string;
    distinguishingText?: string | null;
    links?: EntityLinkInput[];
    /** 省略すると別名は登録しない */
    aliases?: string[];
    /** 省略すると未設定（null） */
    adult?: boolean | null;
  }) => Promise<CreatorWithUsage>;
  updateCreator: (
    id: number,
    data: {
      name?: string;
      distinguishingText?: string | null;
      iconPath?: string | null;
      /** 省略すると既存リンクは変更されない。配列を渡すと全置換 */
      links?: EntityLinkInput[];
      /** 省略すると既存の別名は変更されない。配列を渡すと全置換（[] で全消し） */
      aliases?: string[];
      /** 省略すると現状維持。null は未設定へ戻す */
      adult?: boolean | null;
    }
  ) => Promise<CreatorWithUsage>;
  deleteCreator: (id: number) => Promise<void>;
  uploadCreatorIcon: (id: number, file: File) => Promise<void>;
  /** カバー画像を登録 / 差し替える（本文 = 画像の生バイト）。失敗時はサーバの文言を載せた `ApiError` */
  uploadCreatorCover: (id: number, file: File) => Promise<void>;
  /** カバー画像を外す（冪等）。失敗時はサーバの文言を載せた `ApiError` */
  deleteCreatorCover: (id: number) => Promise<void>;
}

export const creatorApi: CreatorApi = {
  getCreators: async () => {
    const response = await apiFetch(`${API_BASE}/creators`);
    if (!response.ok) throw new Error('クリエイター一覧の取得に失敗しました');
    return response.json();
  },

  createCreator: async (data) => {
    const response = await apiFetch(`${API_BASE}/creators`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'クリエイターの作成に失敗しました');
    }
    return response.json();
  },

  updateCreator: async (id, data) => {
    const response = await apiFetch(`${API_BASE}/creators/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'クリエイターの更新に失敗しました');
    }
    return response.json();
  },

  deleteCreator: async (id) => {
    const response = await apiFetch(`${API_BASE}/creators/${id}`, { method: 'DELETE' });
    if (!response.ok) {
      // サーバは 409 に usageCount 等を添える。呼び出し側が使えるよう detail に載せる
      const { error, ...detail } = await response.json();
      throw new ApiError(response.status, error || 'クリエイターの削除に失敗しました', detail);
    }
  },

  uploadCreatorIcon: async (id, file) => {
    const response = await apiFetch(`${API_BASE}/creators/${id}/icon`, {
      method: 'POST',
      body: file
    });
    if (!response.ok) throw new Error('アイコンのアップロードに失敗しました');
  },

  uploadCreatorCover: async (id, file) => {
    const response = await apiFetch(`${API_BASE}/creators/${id}/cover`, {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file
    });
    if (!response.ok) throw await toApiError(response, 'カバー画像のアップロードに失敗しました');
  },

  deleteCreatorCover: async (id) => {
    const response = await apiFetch(`${API_BASE}/creators/${id}/cover`, { method: 'DELETE' });
    if (!response.ok) throw await toApiError(response, 'カバー画像の削除に失敗しました');
  }
};
