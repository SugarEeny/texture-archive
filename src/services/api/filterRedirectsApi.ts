import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';
// 境界を跨ぐ型は写さず、サーバーの定義を型だけ import する
import type { FilterRedirectsResponse } from '../../../server/routes/contents/filterRedirectsTypes';

export type { FilterRedirectsResponse };

/** 統合で消えたタグ・プラットフォームの統合先。絞り込みチップの「統合済み: 旧 → 新」用 */
export interface FilterRedirectsApi {
  getFilterRedirects: (ids: {
    tagIds: number[];
    platformIds: number[];
  }) => Promise<FilterRedirectsResponse>;
}

export const filterRedirectsApi: FilterRedirectsApi = {
  getFilterRedirects: async ({ tagIds, platformIds }) => {
    const q = new URLSearchParams();
    if (tagIds.length) q.set('tag', tagIds.join(','));
    if (platformIds.length) q.set('pid', platformIds.join(','));
    const qs = q.toString();
    const r = await apiFetch(`${API_BASE}/contents/filter-redirects${qs ? `?${qs}` : ''}`);
    if (!r.ok) throw new Error('統合先の取得に失敗しました');
    return r.json();
  }
};
