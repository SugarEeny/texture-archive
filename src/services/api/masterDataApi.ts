import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';
import type { MasterData } from './types';

/** 各種マスタ（プラットフォーム / クリエイター / タグ等）を一括取得するまとめ API */
export interface MasterDataApi {
  getMasterData: () => Promise<MasterData>;
}

export const masterDataApi: MasterDataApi = {
  getMasterData: async () => {
    const response = await apiFetch(`${API_BASE}/master-data`);
    return response.json();
  }
};
