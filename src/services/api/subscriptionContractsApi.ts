import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';
import type { SubscriptionContract, SubscriptionContractInput } from './types';

/**
 * サブスク契約の CRUD。**admin 限定**で、非 admin は GET も 403 が返る。
 *
 * プラン定義そのもののマスタ CRUD は `subscriptionPlanApi.ts` が担当する（別物）。
 */
export interface SubscriptionContractsApi {
  getSubscriptionContracts: () => Promise<SubscriptionContract[]>;
  createSubscriptionContract: (data: SubscriptionContractInput) => Promise<SubscriptionContract>;
  /** PUT は全項目の置き換え。差分だけ送ると既定値へ戻る項目が出る */
  updateSubscriptionContract: (
    id: number,
    data: SubscriptionContractInput
  ) => Promise<SubscriptionContract>;
  deleteSubscriptionContract: (id: number) => Promise<void>;
}

/**
 * サーバの拒否理由（排他違反 400 / 期間重複 409 / once+終了日 400）をそのまま投げ直す。
 * 理由は本文の `error` にしか無いので、握り潰すと利用者が原因を知る手段が無くなる。
 */
async function failWith(r: Response, fallback: string): Promise<never> {
  const err = await r.json().catch(() => ({}));
  throw new Error((err as { error?: string }).error || fallback);
}

export const subscriptionContractsApi: SubscriptionContractsApi = {
  getSubscriptionContracts: async () => {
    const r = await apiFetch(`${API_BASE}/subscription-contracts`);
    if (!r.ok) return failWith(r, 'サブスク契約の取得に失敗しました');
    return r.json();
  },

  createSubscriptionContract: async (data) => {
    const r = await apiFetch(`${API_BASE}/subscription-contracts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!r.ok) return failWith(r, 'サブスク契約の作成に失敗しました');
    return r.json();
  },

  updateSubscriptionContract: async (id, data) => {
    const r = await apiFetch(`${API_BASE}/subscription-contracts/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!r.ok) return failWith(r, 'サブスク契約の更新に失敗しました');
    return r.json();
  },

  deleteSubscriptionContract: async (id) => {
    const r = await apiFetch(`${API_BASE}/subscription-contracts/${id}`, { method: 'DELETE' });
    if (!r.ok) return failWith(r, 'サブスク契約の削除に失敗しました');
  }
};
