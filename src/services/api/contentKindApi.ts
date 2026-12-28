import type {
  KindChangeBody,
  KindChangeResponse
} from '../../../server/routes/contents/kindChangeTypes';
import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';

/** 作品の種類（購入 / サブスク / SNS）の付け替え。書き込みは admin 限定 */
export interface ContentKindApi {
  /** 作品 `id` の種類を `body.to` へ付け替える（POST /contents/:id/kind）。ファイルは動かさない */
  changeContentKind: (id: number, body: KindChangeBody) => Promise<KindChangeResponse>;
}

export const contentKindApi: ContentKindApi = {
  changeContentKind: async (id, body) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/kind`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw await toApiError(r, '作品の種類を変えられませんでした');
    return r.json();
  }
};
