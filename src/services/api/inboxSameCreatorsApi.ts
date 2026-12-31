import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type {
  SameCreatorsResponse,
  SeparateCreatorsRequest
} from '../../../server/helpers/inbox/accounts/sameCreatorDtoTypes';

// 応答の形はサーバ側の中立モジュールが持つ。写さず import して再 export する
export type * from '../../../server/helpers/inbox/accounts/sameCreatorDtoTypes';

/** 同じ人かもしれないのに、別々のクリエイターになっている組（`/inbox/creators` の上の帯） */
export interface InboxSameCreatorsApi {
  getSameCreators: () => Promise<SameCreatorsResponse>;
  /** 「別の人」と決めて案内に出さない / 取り消す。統合は `applyEntityMerge` */
  separateCreators: (req: SeparateCreatorsRequest) => Promise<void>;
}

export const inboxSameCreatorsApi: InboxSameCreatorsApi = {
  getSameCreators: async () => {
    const r = await apiFetch(`${API_BASE}/inbox/creators/same`);
    if (!r.ok) throw await toApiError(r, '同じ人かもしれない組の取得に失敗しました');
    return r.json();
  },
  separateCreators: async (req) => {
    const r = await apiFetch(`${API_BASE}/inbox/creators/separate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req)
    });
    if (!r.ok) throw await toApiError(r, '「別の人」の変更に失敗しました');
  }
};
