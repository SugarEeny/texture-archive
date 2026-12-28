import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type {
  PayeeCreatorRememberRequest,
  PayeeCreatorRememberResponse,
  PaymentImportRequest,
  PaymentKeepOpenRequest,
  PaymentKeepOpenResponse,
  PaymentImportResponse,
  PaymentProposalsResponse,
  PaymentSkipRequest,
  PaymentSkipResponse
} from '../../../server/helpers/inbox/payments/paymentDtoTypes';

// 要求・応答の形はサーバ側の中立モジュールが持つ。**写さず import して再 export する**
// （inboxApi.ts / inboxFilesApi.ts と同じ流儀）
export type * from '../../../server/helpers/inbox/payments/paymentDtoTypes';

/**
 * 定額支援の決済履歴の取り込み（`docs/inbox-extension.md` §16）。受け皿に溜まった決済を支払先ごとに
 * 見て、サーバーが畳んだ案を人が確定する。決済の額を返すので、サーバー側はすべて `money:read` /
 * admin（`apiScopeRules.ts`）。
 */
export interface InboxPaymentsApi {
  /**
   * 右ペイン。その支払先の全決済を畳んだ案・契約・プランの候補。`creatorId` を渡すと、
   * 候補のプランをそのクリエイターのものに差し替える（人が選んだクリエイター）
   */
  getPaymentProposals: (
    platform: string,
    payee: string,
    creatorId?: number
  ) => Promise<PaymentProposalsResponse>;
  /** 案を契約として確定する。409 は `detail.conflictId` の有無で重なり / 案が古い、を読み分ける */
  importPaymentProposal: (req: PaymentImportRequest) => Promise<PaymentImportResponse>;
  /** 決済に「取り込まない」印を付け外しする */
  skipPayments: (req: PaymentSkipRequest) => Promise<PaymentSkipResponse>;
  /** 終了の案を「継続のまま」にして見送る。今の案と一致しなければ 409（案が古い） */
  keepPaymentContractOpen: (req: PaymentKeepOpenRequest) => Promise<PaymentKeepOpenResponse>;
  /**
   * 採録の作者のサイト上の ID → クリエイターの対応を覚える（取り込みダイアログで人が選んだ作者）。
   * 同じ対応なら書かない。違えば最新の選択で上書きする
   */
  rememberPayeeCreator: (req: PayeeCreatorRememberRequest) => Promise<PayeeCreatorRememberResponse>;
  /** 未取り込みの決済の件数（入口の件数表示用） */
  getPendingPaymentCount: () => Promise<number>;
}

const jsonInit = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export const inboxPaymentsApi: InboxPaymentsApi = {
  getPaymentProposals: async (platform, payee, creatorId) => {
    // payee は `/`・空白・日本語を含みうるので、手でつながず URLSearchParams に任せる
    const q = new URLSearchParams({ platform, payee });
    if (creatorId !== undefined) q.set('creatorId', String(creatorId));
    const r = await apiFetch(`${API_BASE}/inbox/payments/proposals?${q.toString()}`);
    if (!r.ok) throw await toApiError(r, '決済の案の取得に失敗しました');
    return r.json();
  },

  importPaymentProposal: async (req) => {
    const r = await apiFetch(`${API_BASE}/inbox/payments/import`, jsonInit(req));
    if (!r.ok) throw await toApiError(r, '決済の取り込みに失敗しました');
    return r.json();
  },

  skipPayments: async (req) => {
    const r = await apiFetch(`${API_BASE}/inbox/payments/skip`, jsonInit(req));
    if (!r.ok) throw await toApiError(r, '決済の更新に失敗しました');
    return r.json();
  },

  keepPaymentContractOpen: async (req) => {
    const r = await apiFetch(`${API_BASE}/inbox/payments/keep-open`, jsonInit(req));
    if (!r.ok) throw await toApiError(r, '継続のままにする操作に失敗しました');
    return r.json();
  },

  rememberPayeeCreator: async (req) => {
    const r = await apiFetch(`${API_BASE}/inbox/payee-creators/remember`, jsonInit(req));
    if (!r.ok) throw await toApiError(r, '作者の対応の記憶に失敗しました');
    return r.json();
  },

  getPendingPaymentCount: async () => {
    const q = new URLSearchParams({ state: 'pending', pageSize: '1' });
    const r = await apiFetch(`${API_BASE}/inbox/payments?${q.toString()}`);
    if (!r.ok) throw await toApiError(r, '未取り込みの決済の件数を取得できませんでした');
    const body = (await r.json()) as { total: number };
    return body.total;
  }
};
