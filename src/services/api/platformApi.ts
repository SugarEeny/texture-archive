import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import type { BillingPeriod } from '../../../server/helpers/subscriptionContracts/billingPeriod';
import type { PlatformType, PlatformWithUsage } from './types';

/** プラットフォームのマスタ CRUD（一覧 / 作成 / 更新 / 削除 / アイコン） */
export interface PlatformApi {
  getPlatforms: () => Promise<PlatformWithUsage[]>;
  createPlatform: (data: {
    name: string;
    type: PlatformType;
    domains?: string[];
    /** 省略 = 現状維持 / `[]` = 全消し / 配列 = 置き換え */
    aliases?: string[];
    billingPeriod?: BillingPeriod;
    iconPath?: string | null;
  }) => Promise<PlatformWithUsage>;
  updatePlatform: (
    id: number,
    data: {
      name?: string;
      type?: PlatformType;
      /** 省略すると既存ドメインは変更されない。配列を渡すと全置換（`[]` でクリア） */
      domains?: string[];
      /** 省略 = 現状維持 / `[]` = 全消し / 配列 = 置き換え */
      aliases?: string[];
      billingPeriod?: BillingPeriod;
      iconPath?: string | null;
      /** 仮登録を確認済みにする。サーバーは false だけ受ける（仮登録へ戻す口は無い） */
      provisional?: false;
    }
  ) => Promise<PlatformWithUsage>;
  deletePlatform: (id: number) => Promise<void>;
  uploadPlatformIcon: (id: number, file: File) => Promise<void>;
}

export const platformApi: PlatformApi = {
  getPlatforms: async () => {
    const response = await apiFetch(`${API_BASE}/platforms`);
    if (!response.ok) throw new Error('プラットフォーム一覧の取得に失敗しました');
    return response.json();
  },

  createPlatform: async (data) => {
    const response = await apiFetch(`${API_BASE}/platforms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'プラットフォームの作成に失敗しました');
    }
    return response.json();
  },

  updatePlatform: async (id, data) => {
    const response = await apiFetch(`${API_BASE}/platforms/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'プラットフォームの更新に失敗しました');
    }
    return response.json();
  },

  deletePlatform: async (id) => {
    const response = await apiFetch(`${API_BASE}/platforms/${id}`, { method: 'DELETE' });
    if (!response.ok) {
      // サーバは 409 に usageCount 等を添える。呼び出し側が使えるよう detail に載せる
      const { error, ...detail } = await response.json();
      throw new ApiError(response.status, error || 'プラットフォームの削除に失敗しました', detail);
    }
  },

  uploadPlatformIcon: async (id, file) => {
    const response = await apiFetch(`${API_BASE}/platforms/${id}/icon`, {
      method: 'POST',
      body: file
    });
    if (!response.ok) throw new Error('アイコンのアップロードに失敗しました');
  }
};
