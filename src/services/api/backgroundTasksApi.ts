import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import type { TaskSnapshot } from '../../types/backgroundTasks';

/**
 * バックグラウンドタスクの観測 API。
 *
 * 一覧・中断・破棄だけが共通で、**開始はタスクごとの API**（指紋の走査なら
 * `duplicatesApi.startFingerprintBackfill`）。全て admin 限定なので、
 * 非 admin では 403 が返る前提で呼び出し側が握り潰す。
 */
export interface BackgroundTasksApi {
  /** 走行中・終了済みのタスク一覧。終了済みは人が破棄するまで残る */
  listBackgroundTasks: () => Promise<TaskSnapshot[]>;
  /**
   * 中断を要求する。**即座には止まらない** — 実処理が次の 1 件を始める前に降りるので、
   * 返ってきた時点ではまだ running のことがある。
   */
  cancelBackgroundTask: (id: string) => Promise<TaskSnapshot | null>;
  /** 終了済みのタスクを一覧から消す。走行中は 409 */
  dismissBackgroundTask: (id: string) => Promise<void>;
}

async function toApiError(r: Response, fallback: string): Promise<ApiError> {
  const body: unknown = await r.json().catch(() => null);
  const message =
    body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error
      : fallback;
  return new ApiError(r.status, message, body ?? undefined);
}

export const backgroundTasksApi: BackgroundTasksApi = {
  listBackgroundTasks: async () => {
    const r = await apiFetch(`${API_BASE}/background-tasks`);
    if (!r.ok) throw await toApiError(r, 'バックグラウンドタスクの取得に失敗しました');
    const body: { tasks: TaskSnapshot[] } = await r.json();
    return body.tasks;
  },

  cancelBackgroundTask: async (id) => {
    const r = await apiFetch(`${API_BASE}/background-tasks/${encodeURIComponent(id)}/cancel`, {
      method: 'POST'
    });
    if (!r.ok) throw await toApiError(r, '中断に失敗しました');
    const body: { task: TaskSnapshot | null } = await r.json();
    return body.task;
  },

  dismissBackgroundTask: async (id) => {
    const r = await apiFetch(`${API_BASE}/background-tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (!r.ok) throw await toApiError(r, 'タスクの破棄に失敗しました');
  }
};
