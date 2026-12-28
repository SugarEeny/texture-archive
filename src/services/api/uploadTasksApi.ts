import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
// 型はサーバー定義をそのまま参照する（写すと片方だけ増えても型検査を通る）
import type {
  UploadTaskClientEvent,
  UploadTaskListResponse,
  UploadTaskResult,
  UploadTaskScope
} from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import type { CreateUploadTaskInput } from '../../../server/helpers/uploadTasks/uploadTaskSchema';

export type { CreateUploadTaskInput };

export interface ListUploadTasksParams {
  scope: UploadTaskScope;
  /** 'all' は送らない（サーバーの既定） */
  result?: UploadTaskResult;
  /** admin の絞り込み */
  userId?: string;
  cursor?: string;
  limit?: number;
}

export interface UploadTasksApi {
  listUploadTasks: (params: ListUploadTasksParams) => Promise<UploadTaskListResponse>;
  /** 冪等。同じ id の再送は無害 */
  createUploadTask: (body: CreateUploadTaskInput) => Promise<void>;
  /** 受け付けない遷移もサーバーは 200 を返す */
  postUploadTaskEvent: (id: string, event: UploadTaskClientEvent) => Promise<void>;
}

async function toApiError(r: Response, fallback: string): Promise<ApiError> {
  const body: unknown = await r.json().catch(() => null);
  const message =
    body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error
      : fallback;
  return new ApiError(r.status, message, body ?? undefined);
}

function buildQuery(p: ListUploadTasksParams): string {
  const q = new URLSearchParams({ scope: p.scope });
  if (p.result && p.result !== 'all') q.set('result', p.result);
  if (p.userId) q.set('userId', p.userId);
  if (p.cursor) q.set('cursor', p.cursor);
  if (p.limit != null) q.set('limit', String(p.limit));
  return q.toString();
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export const uploadTasksApi: UploadTasksApi = {
  listUploadTasks: async (params) => {
    const r = await apiFetch(`${API_BASE}/upload-tasks?${buildQuery(params)}`);
    if (!r.ok) throw await toApiError(r, 'アップロードタスクの取得に失敗しました');
    return r.json();
  },

  createUploadTask: async (body) => {
    const r = await apiFetch(`${API_BASE}/upload-tasks`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(body)
    });
    if (!r.ok) throw await toApiError(r, 'アップロードの記録に失敗しました');
  },

  postUploadTaskEvent: async (id, event) => {
    const r = await apiFetch(`${API_BASE}/upload-tasks/${encodeURIComponent(id)}/events`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(event)
    });
    if (!r.ok) throw await toApiError(r, 'アップロードの記録に失敗しました');
  }
};
