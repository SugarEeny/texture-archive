import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type {
  InboxCountsResponse,
  PlanConfirmRequest,
  PlanConfirmResponse
} from '../../../server/helpers/inbox/plans/planDtoTypes';

// 要求・応答の形はサーバ側の中立モジュールが持つ。写さず import して再 export する
export type * from '../../../server/helpers/inbox/plans/planDtoTypes';

/**
 * 届いたプランをクリエイター単位で登録する画面（`/inbox/creators`）と、取り込みの種類ごとの件数。
 * プランの額を返すので、サーバー側は `money:read`（確定だけ `master:write`）/ admin（`apiScopeRules.ts`）。
 */
export interface InboxPlansApi {
  /** クリエイターを確定して、届いたプランをまとめてマスタに登録する（同じ対応でも反映をやり直す） */
  confirmPlanCreator: (req: PlanConfirmRequest) => Promise<PlanConfirmResponse>;
  /** 取り込みの種類ごとの「まだ片付いていない件数」（サイドバー・パンくずのバッジ用） */
  getInboxCounts: () => Promise<InboxCountsResponse>;
}

export const inboxPlansApi: InboxPlansApi = {
  confirmPlanCreator: async (req) => {
    const r = await apiFetch(`${API_BASE}/inbox/plans/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req)
    });
    if (!r.ok) throw await toApiError(r, 'プランの登録に失敗しました');
    return r.json();
  },

  getInboxCounts: async () => {
    const r = await apiFetch(`${API_BASE}/inbox/counts`);
    if (!r.ok) throw await toApiError(r, '件数の取得に失敗しました');
    return r.json();
  }
};
