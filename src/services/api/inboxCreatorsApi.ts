import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type {
  CreatorConfirmRequest,
  CreatorConfirmResponse,
  CreatorInboxDeleteRequest,
  CreatorInboxDeleteResponse,
  CreatorInboxResponse,
  CreatorProfileDetailResponse
} from '../../../server/helpers/inbox/creators/creatorInboxDtoTypes';

// 要求・応答の形はサーバ側の中立モジュールが持つ。写さず import して再 export する
export type * from '../../../server/helpers/inbox/creators/creatorInboxDtoTypes';

/**
 * 届いたクリエイター（支払先）を、決済・プラン・プロフィールまとめて確定する画面（`/inbox/creators`）。
 */
export interface InboxCreatorsApi {
  /** 左ペイン + 右ペインの元。クリエイターごとの件数・対応・決済・プラン・プロフィール */
  getInboxCreators: () => Promise<CreatorInboxResponse>;
  /** 届いたプロフィールとマスタの比較（creatorId は確定前の候補。無ければ null） */
  getInboxCreatorProfile: (
    profileId: number,
    creatorId: number | null
  ) => Promise<CreatorProfileDetailResponse>;
  /** クリエイターを確定して、決済・プラン・プロフィールをまとめて反映する */
  confirmInboxCreator: (req: CreatorConfirmRequest) => Promise<CreatorConfirmResponse>;
  /** 届いたプランとプロフィールを消す。決済・覚えた対応・マスタは残る */
  deleteInboxCreator: (req: CreatorInboxDeleteRequest) => Promise<CreatorInboxDeleteResponse>;
}

export const inboxCreatorsApi: InboxCreatorsApi = {
  getInboxCreators: async () => {
    const r = await apiFetch(`${API_BASE}/inbox/creators`);
    if (!r.ok) throw await toApiError(r, 'クリエイターの取得に失敗しました');
    return r.json();
  },

  getInboxCreatorProfile: async (profileId, creatorId) => {
    const q = creatorId == null ? '' : `?creatorId=${creatorId}`;
    const r = await apiFetch(`${API_BASE}/inbox/creator-profiles/${profileId}${q}`);
    if (!r.ok) throw await toApiError(r, 'プロフィールの取得に失敗しました');
    return r.json();
  },

  confirmInboxCreator: async (req) => {
    const r = await apiFetch(`${API_BASE}/inbox/creators/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req)
    });
    if (!r.ok) throw await toApiError(r, 'クリエイターの確定に失敗しました');
    return r.json();
  },

  deleteInboxCreator: async (req) => {
    const r = await apiFetch(`${API_BASE}/inbox/creators/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req)
    });
    if (!r.ok) throw await toApiError(r, 'プラン・プロフィールの削除に失敗しました');
    return r.json();
  }
};
