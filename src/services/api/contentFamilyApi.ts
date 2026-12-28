import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';

/** 本体の入れ替え（POST /contents/:id/promote）の結果 */
export interface PromoteContentResult {
  /** 新しい本体（= 呼び出した id） */
  mainId: number;
  previousMainId: number;
  /** 本文の参照を張り替えた記事の数 */
  rewrittenArticles: number;
  /** 本文の張り替えに失敗した記事。DB の入れ替え自体は成功している */
  failedArticleIds: number[];
}

/** 家族（本体 + バリアント）の構造を変える操作。書き込みは admin 限定 */
export interface ContentFamilyApi {
  /** バリアント `id` を本体にし、今の本体をバリアントにする。2 回行うと元へ戻る */
  promoteContent: (id: number) => Promise<PromoteContentResult>;
}

export const contentFamilyApi: ContentFamilyApi = {
  promoteContent: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/promote`, { method: 'POST' });
    if (!r.ok) throw await toApiError(r, '本体の入れ替えに失敗しました');
    return r.json();
  }
};
