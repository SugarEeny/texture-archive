import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';
import type { PlatformType } from './types';

/**
 * タイトルが似ている既存作品からフォーム値を引き継ぐための候補取得。
 *
 * レスポンス型を `types.ts` ではなくここに置くのは、`types.ts` が行数の絶対上限（300行）に
 * 迫っているため。消費側は `src/services/api.ts` の再 export 経由で受け取れる。
 */

/**
 * 引き継げる「値」だけを載せる。
 * タイトル・巻数・評価・リリース日・外部ID・URL・価格・ファイルは巻ごとに違うので含めない。
 */
export interface CarryoverValues {
  creators: { id: number; name: string; roleId: string }[];
  tags: { id: number; name: string; primaryParentTitle: string | null }[];
  seriesName: string | null;
  /** 買い切り作品のみ */
  publisher: { id: number; name: string } | null;
  /** 定期購読 / SNS のみ */
  author: { id: number; name: string } | null;
  contentTypeId: string;
  maturityRatingId: string | null;
  platform: { id: number; type: PlatformType } | null;
}

export interface CarryoverCandidate {
  contentId: number;
  title: string;
  /** `/api/media/<id>/thumbnail`。サムネ未設定は null（生パスは返さない） */
  thumbnailUrl: string | null;
  /** 0..1 の類似度。1 = 巻数を除いた幹が完全一致（＝番号違い） */
  score: number;
  values: CarryoverValues;
}

export interface CarryoverCandidatesResponse {
  candidates: CarryoverCandidate[];
}

export interface CarryoverApi {
  getCarryoverCandidates: (
    title: string,
    opts?: { limit?: number; signal?: AbortSignal }
  ) => Promise<CarryoverCandidatesResponse>;
}

export const carryoverApi: CarryoverApi = {
  getCarryoverCandidates: async (title, opts) => {
    const params = new URLSearchParams({ title });
    if (opts?.limit !== undefined) params.set('limit', String(opts.limit));
    const response = await apiFetch(`${API_BASE}/carryover-candidates?${params}`, {
      signal: opts?.signal
    });
    if (!response.ok) throw new Error('引き継ぎ候補の取得に失敗しました');
    return response.json();
  }
};
