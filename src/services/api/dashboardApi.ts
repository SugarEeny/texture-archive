import type {
  DashboardBody,
  DashboardCols,
  DashboardDetail,
  DashboardFitMode,
  DashboardSummary
} from '../../types/dashboard';
import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';

/**
 * POST / PUT が受け取るダッシュボードの全項目（server の createDashboardSchema / putDashboardSchema と対応）。
 * name 以外は省略可能で、既定値はサーバー側の zod が埋める。
 */
export interface DashboardInput {
  name: string;
  icon?: string;
  isPublic?: boolean;
  cols?: DashboardCols;
  fitMode?: DashboardFitMode;
  rowHeight?: number;
  rows?: number;
  /** 要素どうしの重なりを許すか */
  allowOverlap?: boolean;
  body?: DashboardBody;
}

/**
 * PATCH が受け取るメタの部分更新（server の patchDashboardSchema と対応）。
 * body を含められないのは、サイドバーからのリネーム / 共有トグルが body を持っていないため
 * （持たせると空 body で本体を吹き飛ばす事故になる）。
 */
export type DashboardMetaPatch = Partial<Omit<DashboardInput, 'body'>>;

export interface DashboardApi {
  /** 自分の全件 + 他人の公開全件。body は含まない（サイドバー用） */
  getDashboards: () => Promise<DashboardSummary[]>;
  /** 1件を body 込みで取る */
  getDashboard: (id: string) => Promise<DashboardDetail>;
  createDashboard: (input: DashboardInput) => Promise<DashboardDetail>;
  /** メタ + body を丸ごと差し替える（編集ドロワーからの保存） */
  putDashboard: (id: string, input: DashboardInput) => Promise<DashboardDetail>;
  /** メタだけを部分更新する。返るのは body を含まないメタ */
  patchDashboard: (id: string, patch: DashboardMetaPatch) => Promise<DashboardSummary>;
  deleteDashboard: (id: string) => Promise<void>;
  /** 配列の順序がそのまま自分のダッシュボードの並び順になる */
  reorderDashboards: (ids: string[]) => Promise<void>;
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export const dashboardApi: DashboardApi = {
  getDashboards: async () => {
    const r = await apiFetch(`${API_BASE}/dashboards`);
    if (!r.ok) throw new Error('ダッシュボードの取得に失敗しました');
    return r.json();
  },

  getDashboard: async (id) => {
    const r = await apiFetch(`${API_BASE}/dashboards/${id}`);
    if (!r.ok) throw new Error('ダッシュボードの取得に失敗しました');
    return r.json();
  },

  createDashboard: async (input) => {
    const r = await apiFetch(`${API_BASE}/dashboards`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(input)
    });
    if (!r.ok) throw new Error('ダッシュボードの作成に失敗しました');
    return r.json();
  },

  putDashboard: async (id, input) => {
    const r = await apiFetch(`${API_BASE}/dashboards/${id}`, {
      method: 'PUT',
      headers: JSON_HEADERS,
      body: JSON.stringify(input)
    });
    if (!r.ok) throw new Error('ダッシュボードの保存に失敗しました');
    return r.json();
  },

  patchDashboard: async (id, patch) => {
    const r = await apiFetch(`${API_BASE}/dashboards/${id}`, {
      method: 'PATCH',
      headers: JSON_HEADERS,
      body: JSON.stringify(patch)
    });
    if (!r.ok) throw new Error('ダッシュボードの更新に失敗しました');
    return r.json();
  },

  deleteDashboard: async (id) => {
    const r = await apiFetch(`${API_BASE}/dashboards/${id}`, { method: 'DELETE' });
    if (!r.ok) throw new Error('ダッシュボードの削除に失敗しました');
  },

  reorderDashboards: async (ids) => {
    const r = await apiFetch(`${API_BASE}/dashboards/order`, {
      method: 'PUT',
      headers: JSON_HEADERS,
      body: JSON.stringify({ ids })
    });
    if (!r.ok) throw new Error('ダッシュボードの並び替えに失敗しました');
  }
};
