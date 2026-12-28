import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type { PublisherInboxResponse } from '../../../server/helpers/inbox/publisherInbox/publisherInboxDtoTypes';
import {
  COLLECTED_DELETE_LIMITS,
  type CollectedDeleteResult
} from '../../../server/helpers/inbox/collectedDeleteTypes';
import { chunkIds } from '../../utils/collected/collectedDeletion';

// 応答の形はサーバ側の中立モジュールが持つ。写さず import して再 export する
export type * from '../../../server/helpers/inbox/publisherInbox/publisherInboxDtoTypes';

/**
 * 届いたパブリッシャーのプロフィールを Publisher へ結びつける画面（`/inbox/publishers`）。
 * 確定は既存の `rememberSitePublisher`、作成は `createPublisher` を使う。
 */
export interface InboxPublishersApi {
  /** 未確定・確定済みの両方を返す。絞り込みは画面でする */
  getInboxPublishers: () => Promise<PublisherInboxResponse>;
  /** 届いたプロフィール（受け皿の行）を 1 件消す。Publisher 本体と覚えた対応は残る */
  deletePublisherProfile: (profileId: number) => Promise<CollectedDeleteResult>;
  /** まとめて消す。`COLLECTED_DELETE_LIMITS.maxIds` ごとに分割して順に投げ、`deleted` を合算する */
  deletePublisherProfiles: (profileIds: number[]) => Promise<CollectedDeleteResult>;
}

export const inboxPublishersApi: InboxPublishersApi = {
  getInboxPublishers: async () => {
    const r = await apiFetch(`${API_BASE}/inbox/publishers`);
    if (!r.ok) throw await toApiError(r, 'パブリッシャーの取り込み一覧の取得に失敗しました');
    return r.json();
  },

  deletePublisherProfile: async (profileId) => {
    const r = await apiFetch(`${API_BASE}/inbox/publisher-profiles/${profileId}`, {
      method: 'DELETE'
    });
    if (!r.ok) throw await toApiError(r, 'プロフィールの削除に失敗しました');
    return r.json();
  },

  deletePublisherProfiles: async (profileIds) => {
    let deleted = 0;
    for (const chunk of chunkIds(profileIds, COLLECTED_DELETE_LIMITS.maxIds)) {
      const r = await apiFetch(`${API_BASE}/inbox/publisher-profiles/batch-delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: chunk })
      });
      if (!r.ok) throw await toApiError(r, 'プロフィールの一括削除に失敗しました');
      const body: CollectedDeleteResult = await r.json();
      deleted += body.deleted;
    }
    return { deleted };
  }
};
