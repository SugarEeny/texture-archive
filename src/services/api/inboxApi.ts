import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type {
  AttachContentResult,
  PurchaseLinkOutcome
} from '../../../server/helpers/inbox/attachTypes';
import type {
  CollectedItem,
  CollectedListResponse,
  CollectedResolved,
  CollectedTotalResponse
} from '../../../server/helpers/inbox/collectedDtoTypes';
import type { MatchCandidate } from '../../../server/helpers/inbox/applyDtoTypes';
import type {
  SitePublisherRememberRequest,
  SitePublisherRememberResponse
} from '../../../server/helpers/inbox/publisherProfiles/publisherProfileDtoTypes';
import type {
  CollectedDeleteResult,
  CollectedDeletePreview
} from '../../../server/helpers/inbox/collectedDeleteTypes';
import { COLLECTED_DELETE_LIMITS } from '../../../server/helpers/inbox/collectedDeleteTypes';
import { chunkIds } from '../../utils/collected/collectedDeletion';

export type {
  CollectedPayload,
  CollectedCreator
} from '../../../server/helpers/inbox/collectedSchema';
export type {
  AttachContentResult,
  PurchaseLinkOutcome
} from '../../../server/helpers/inbox/attachTypes';
// 応答の形はサーバ側の中立モジュールが持つ。**写さず import して再 export する**
export type {
  CollectedLinkedContent,
  CollectedItem,
  CollectedListResponse,
  CollectedCounts,
  CollectedResolvedCreator,
  CollectedResolved,
  CollectedPurchase
} from '../../../server/helpers/inbox/collectedDtoTypes';
// 一括反映と同じ候補の形（似た作品の1件版）。同じ理由で写さず import する
export type { MatchCandidate } from '../../../server/helpers/inbox/applyDtoTypes';
export type {
  SitePublisherRememberRequest,
  SitePublisherRememberResponse
} from '../../../server/helpers/inbox/publisherProfiles/publisherProfileDtoTypes';
// 削除の応答と上限。同じ理由で写さず import する
export type {
  CollectedDeleteResult,
  CollectedDeletePreview
} from '../../../server/helpers/inbox/collectedDeleteTypes';

/**
 * `?sort=` の値。サーバの `COLLECTED_SORTS`（`server/routes/inbox/collectedQuery.ts`）と
 * 同じ3値。写さず import しないのは、あちらが Prisma 依存のモジュール群（`HttpError` /
 * `findLinkedCollectedIds` 等）を経由しており、`collectedDtoTypes.ts` のような
 * 境界中立の型ファイルではないため（import type でも型検査がモジュール全体に及ぶ）
 */
export type CollectedSort = 'collected_desc' | 'collected_asc' | 'title_asc';

export interface CollectedListParams {
  /** Platform の名前。空文字は未指定と同じ */
  platform?: string;
  /** true = 紐付け済みだけ / false = 未紐付けだけ / 省略 = 両方 */
  linked?: boolean;
  /** externalId と組で完全一致（編集ページの鍵一致用）。空文字は未指定と同じ */
  platformId?: number;
  externalId?: string;
  broken?: boolean;
  /** 題名 or externalId の部分一致。空文字は未指定と同じ */
  q?: string;
  /** 省略時はサーバの既定（collected_desc） */
  sort?: CollectedSort;
  page?: number;
  pageSize?: number;
}

export interface AttachCollectedInput {
  platform: string;
  externalId: string;
  contentId: number;
  /**
   * 人が採録の購入を取り込んだか。true のときだけ、作品の価格記録へ「この購入から取り込んだ」
   * 印を張る（**金額は書かない**。作品の支出を作るのはフォーム側）。既定 false
   */
  recordPurchase?: boolean;
}

/**
 * `POST /inbox/attach` の応答。サーバの Prisma 非依存の型モジュールから **import type** する
 * （境界を跨ぐ型は写さない）。呼び出し側の名前は据え置き
 */
export type AttachCollectedResult = AttachContentResult;
export type CollectedPurchaseLinkOutcome = PurchaseLinkOutcome;

/** `GET /inbox/collected/:id/candidates` の応答 */
export interface CollectedCandidatesResponse {
  candidates: MatchCandidate[];
}

export interface RoleAliasRememberItem {
  platformId: number;
  sourceRole: string;
  creatorTypeId: string;
}
export type RoleAliasRememberOutcome = 'created' | 'updated' | 'unchanged';
export interface RoleAliasRememberResult extends RoleAliasRememberItem {
  outcome: RoleAliasRememberOutcome;
}

/**
 * 採録（ブラウザ拡張が商品ページから拾ったメタデータ）の読み出しと、作品への紐付け。
 * 採録そのものの投函は拡張が API キーで行うので画面からは叩かない（`docs/inbox-extension.md`）。
 * **削除だけは逆に拡張は行わず、画面（Cookie セッション）からだけ叩く**
 */
export interface InboxApi {
  getCollectedList: (params?: CollectedListParams) => Promise<CollectedListResponse>;
  /** 今の絞り込みでの件数だけ（`?countOnly=1`）。page / pageSize は無視される */
  getCollectedTotal: (params?: CollectedListParams) => Promise<number>;
  getCollected: (id: number) => Promise<CollectedItem>;
  /** contentId は編集ページだけが渡す（引き取り可否と記事の有無を返してもらうため） */
  getCollectedResolved: (id: number, contentId?: number) => Promise<CollectedResolved>;
  /** 採録1件に対する似た作品の候補（一括反映の findMatchCandidates と同じ規則の単品版） */
  getCollectedCandidates: (id: number) => Promise<CollectedCandidatesResponse>;
  attachCollected: (input: AttachCollectedInput) => Promise<AttachCollectedResult>;
  /** 取り込みダイアログ確定時の「選んだ対応を覚える」。同鍵は後勝ちで畳まれる */
  rememberRoleAliases: (items: RoleAliasRememberItem[]) => Promise<RoleAliasRememberResult[]>;
  /** 取り込みダイアログで確定したサークルを、サイト上の ID の対応表へ覚える（§21） */
  rememberSitePublisher: (
    req: SitePublisherRememberRequest
  ) => Promise<SitePublisherRememberResponse>;
  /** `<img src>` と fetch → blob（サムネ取り込み）の両方で使う。Cookie セッション専用 */
  buildCollectedThumbnailUrl: (id: number) => string;
  /** 採録1件を削除する */
  deleteCollected: (id: number) => Promise<CollectedDeleteResult>;
  /**
   * 採録を一括削除する。`COLLECTED_DELETE_LIMITS.maxIds` ごとに分割して順に投げ、
   * `deleted` を合算して返す
   */
  deleteCollectedBatch: (ids: number[]) => Promise<CollectedDeleteResult>;
  /** 一括削除の確認ダイアログ用の下見。同じく分割して投げ、3つの数をそれぞれ合算する */
  previewCollectedDelete: (ids: number[]) => Promise<CollectedDeletePreview>;
}

/** 指定したものだけ載せる。boolean の false は絞り込みそのものなので落とさない */
function buildCollectedListQuery(params?: CollectedListParams): string {
  const q = new URLSearchParams();
  if (params?.platform) q.set('platform', params.platform);
  if (params?.linked !== undefined) q.set('linked', String(params.linked));
  if (params?.platformId !== undefined) q.set('platformId', String(params.platformId));
  if (params?.externalId) q.set('externalId', params.externalId);
  if (params?.broken !== undefined) q.set('broken', String(params.broken));
  if (params?.q) q.set('q', params.q);
  if (params?.sort !== undefined) q.set('sort', params.sort);
  if (params?.page !== undefined) q.set('page', String(params.page));
  if (params?.pageSize !== undefined) q.set('pageSize', String(params.pageSize));
  const qs = q.toString();
  return qs ? `?${qs}` : '';
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export const inboxApi: InboxApi = {
  getCollectedList: async (params) => {
    const r = await apiFetch(`${API_BASE}/inbox/collected${buildCollectedListQuery(params)}`);
    if (!r.ok) throw await toApiError(r, '採録一覧の取得に失敗しました');
    return r.json();
  },

  getCollectedTotal: async (params) => {
    const qs = buildCollectedListQuery(params);
    const r = await apiFetch(`${API_BASE}/inbox/collected${qs}${qs ? '&' : '?'}countOnly=1`);
    if (!r.ok) throw await toApiError(r, '採録の件数の取得に失敗しました');
    return ((await r.json()) as CollectedTotalResponse).total;
  },

  getCollected: async (id) => {
    const r = await apiFetch(`${API_BASE}/inbox/collected/${id}`);
    if (!r.ok) throw await toApiError(r, '採録の取得に失敗しました');
    return r.json();
  },

  getCollectedResolved: async (id, contentId) => {
    const qs = contentId !== undefined ? `?contentId=${contentId}` : '';
    const r = await apiFetch(`${API_BASE}/inbox/collected/${id}/resolved${qs}`);
    if (!r.ok) throw await toApiError(r, '採録の解決に失敗しました');
    return r.json();
  },

  getCollectedCandidates: async (id) => {
    const r = await apiFetch(`${API_BASE}/inbox/collected/${id}/candidates`);
    if (!r.ok) throw await toApiError(r, '似た作品の取得に失敗しました');
    return r.json();
  },

  attachCollected: async ({ recordPurchase = false, ...key }) => {
    const r = await apiFetch(
      `${API_BASE}/inbox/attach`,
      jsonInit('POST', { ...key, recordPurchase })
    );
    if (!r.ok) throw await toApiError(r, '採録の紐付けに失敗しました');
    return r.json();
  },

  rememberRoleAliases: async (items) => {
    const r = await apiFetch(`${API_BASE}/role-aliases/remember`, jsonInit('POST', { items }));
    if (!r.ok) throw await toApiError(r, '役割の対応の記憶に失敗しました');
    const body: { results: RoleAliasRememberResult[] } = await r.json();
    return body.results;
  },

  rememberSitePublisher: async (req) => {
    const r = await apiFetch(`${API_BASE}/inbox/site-publishers/remember`, jsonInit('POST', req));
    if (!r.ok) throw await toApiError(r, 'パブリッシャーの対応の記憶に失敗しました');
    return r.json();
  },

  buildCollectedThumbnailUrl: (id) => `${API_BASE}/inbox/collected/${id}/thumbnail`,

  deleteCollected: async (id) => {
    const r = await apiFetch(`${API_BASE}/inbox/collected/${id}`, { method: 'DELETE' });
    if (!r.ok) throw await toApiError(r, '採録の削除に失敗しました');
    return r.json();
  },

  deleteCollectedBatch: async (ids) => {
    let deleted = 0;
    for (const chunk of chunkIds(ids, COLLECTED_DELETE_LIMITS.maxIds)) {
      const r = await apiFetch(
        `${API_BASE}/inbox/collected/batch-delete`,
        jsonInit('POST', { ids: chunk })
      );
      if (!r.ok) throw await toApiError(r, '採録の一括削除に失敗しました');
      const body: CollectedDeleteResult = await r.json();
      deleted += body.deleted;
    }
    return { deleted };
  },

  previewCollectedDelete: async (ids) => {
    let total = 0;
    let linked = 0;
    let purchased = 0;
    for (const chunk of chunkIds(ids, COLLECTED_DELETE_LIMITS.maxIds)) {
      const r = await apiFetch(
        `${API_BASE}/inbox/collected/batch-delete/preview`,
        jsonInit('POST', { ids: chunk })
      );
      if (!r.ok) throw await toApiError(r, '削除内容の確認に失敗しました');
      const body: CollectedDeletePreview = await r.json();
      total += body.total;
      linked += body.linked;
      purchased += body.purchased;
    }
    return { total, linked, purchased };
  }
};
