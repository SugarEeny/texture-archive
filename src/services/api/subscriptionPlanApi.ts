import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type { SubscriptionPlan, SubscriptionPlanWithUsage } from './types';

/**
 * プラン一覧の作者絞り込み。同名別人が居るため id での絞り込みが本筋で、
 * authorName は id を持たない旧呼び出し元のための後方互換。
 */
export interface SubscriptionPlanQuery {
  authorId?: number;
  authorName?: string;
  /**
   * 廃止済み（archivedAt あり）のプランも含めるか。既定は有効なものだけ。
   * 入力フォームは **true** で引く — 候補一覧と「既存か」の判定を同じ母集団にしないと、
   * 廃止済みの名前が候補から消えているせいで「(新規作成)」と出るのに、
   * サーバの find-or-create は廃止済みの行を返す、という食い違いが起きる。
   */
  includeArchived?: boolean;
}

/** サブスクプランのマスタ CRUD（契約そのものは `subscriptionContractsApi.ts` が担当） */
export interface SubscriptionPlanApi {
  /** 文字列を渡す旧シグネチャ（= authorName）も受け付ける */
  getSubscriptionPlans: (query?: string | SubscriptionPlanQuery) => Promise<SubscriptionPlan[]>;
  /**
   * 作者は `authorId` を優先して渡すこと。`authorName` だけだとサーバが
   * `creator.findFirst({ where: { name } })` で引くため、同名別人（Creator は
   * `@@unique([name, distinguishingText])`）では先着1名のプランになってしまう。
   */
  createSubscriptionPlan: (params: {
    name: string;
    tier: number;
    authorId?: number;
    authorName?: string;
    /** 月額。fee と currency は両方そろえるか両方 null / 省略（null で消える） */
    fee?: number | null;
    currency?: string | null;
    /** 説明文。省略は未設定、null / 空は無し */
    description?: string | null;
  }) => Promise<SubscriptionPlan>;
  archiveSubscriptionPlan: (id: number) => Promise<void>;
  getSubscriptionPlansWithUsage: (
    includeArchived?: boolean
  ) => Promise<SubscriptionPlanWithUsage[]>;
  updateSubscriptionPlan: (
    id: number,
    data: {
      name?: string;
      tier?: number;
      authorId?: number;
      /** 省略は変更しない、null で消える。currency とそろえて渡す */
      fee?: number | null;
      currency?: string | null;
      /** 省略は変更しない、null で消える */
      description?: string | null;
    }
  ) => Promise<SubscriptionPlanWithUsage>;
  deleteSubscriptionPlan: (id: number) => Promise<void>;
  /**
   * 横長バナー画像を登録 / 差し替える（本文 = 画像の生バイト）。失敗時はサーバの文言を載せた
   * `ApiError`（SVG・不明形式・空は 400、プラン無しは 404）。戻り値は無い — 呼び出し側は一覧を取り直す
   */
  uploadSubscriptionPlanBanner: (id: number, file: File) => Promise<void>;
  /** バナー画像を外す（冪等）。失敗時はサーバの文言を載せた `ApiError` */
  deleteSubscriptionPlanBanner: (id: number) => Promise<void>;
}

export const subscriptionPlanApi: SubscriptionPlanApi = {
  getSubscriptionPlans: async (query) => {
    const { authorId, authorName, includeArchived }: SubscriptionPlanQuery =
      typeof query === 'string' ? { authorName: query } : (query ?? {});
    const params = new URLSearchParams();
    if (authorId != null) {
      params.set('authorId', String(authorId));
    } else if (authorName) {
      params.set('authorName', authorName);
    }
    if (includeArchived) params.set('includeArchived', 'true');
    const q = params.toString();
    const response = await apiFetch(`${API_BASE}/subscription-plans${q ? `?${q}` : ''}`);
    return response.json();
  },

  createSubscriptionPlan: async ({
    name,
    tier,
    authorId,
    authorName,
    fee,
    currency,
    description
  }) => {
    const response = await apiFetch(`${API_BASE}/subscription-plans`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, tier, authorId, authorName, fee, currency, description })
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'プランの作成に失敗しました');
    }
    return response.json();
  },

  archiveSubscriptionPlan: async (id) => {
    await apiFetch(`${API_BASE}/subscription-plans/${id}/archive`, { method: 'PATCH' });
  },

  getSubscriptionPlansWithUsage: async (includeArchived) => {
    const q = includeArchived ? '?includeArchived=true' : '';
    const response = await apiFetch(`${API_BASE}/subscription-plans${q}`);
    if (!response.ok) throw new Error('サブスクプラン一覧の取得に失敗しました');
    return response.json();
  },

  updateSubscriptionPlan: async (id, data) => {
    const response = await apiFetch(`${API_BASE}/subscription-plans/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new ApiError(response.status, err.error || 'サブスクプランの更新に失敗しました');
    }
    return response.json();
  },

  deleteSubscriptionPlan: async (id) => {
    const response = await apiFetch(`${API_BASE}/subscription-plans/${id}`, { method: 'DELETE' });
    if (!response.ok) {
      // サーバは 409 に usageCount 等を添える。呼び出し側が使えるよう detail に載せる
      const { error, ...detail } = await response.json();
      throw new ApiError(response.status, error || 'サブスクプランの削除に失敗しました', detail);
    }
  },

  uploadSubscriptionPlanBanner: async (id, file) => {
    const response = await apiFetch(`${API_BASE}/subscription-plans/${id}/banner`, {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file
    });
    if (!response.ok) throw await toApiError(response, 'バナー画像のアップロードに失敗しました');
  },

  deleteSubscriptionPlanBanner: async (id) => {
    const response = await apiFetch(`${API_BASE}/subscription-plans/${id}/banner`, {
      method: 'DELETE'
    });
    if (!response.ok) throw await toApiError(response, 'バナー画像の削除に失敗しました');
  }
};
