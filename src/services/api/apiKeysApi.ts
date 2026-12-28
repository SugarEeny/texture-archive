import { apiFetch } from '../apiFetch';

/**
 * API キーの管理。
 *
 * `/api/auth` 配下だが `src/services/auth.ts`（生 fetch）ではなく `apiFetch` を使う。
 * あちらが生 fetch なのは「401 = 未ログインを正常扱いしたい」ためで、
 * こちらは設定画面を開いている＝ログイン済みが前提なので、
 * 401 は `auth:unauthorized` として扱ってよい。
 */

const BASE = '/api/auth/api-keys';

export interface ApiKeySummary {
  id: string;
  name: string;
  /** 表示用の先頭部分。トークン本体は発行時にしか受け取れない */
  prefix: string;
  scopes: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface ApiKeyListResponse {
  keys: ApiKeySummary[];
  /** そのユーザーが自分のキーに付けられるスコープ。role の対応表はサーバーが持つ */
  grantableScopes: string[];
}

export interface CreateApiKeyInput {
  name: string;
  scopes: string[];
  expiresInDays?: number;
}

/** 発行直後だけ返る生トークン付きのレスポンス */
export interface CreatedApiKey {
  key: ApiKeySummary;
  token: string;
}

async function readError(r: Response, fallback: string): Promise<never> {
  const body = await r.json().catch(() => null);
  throw new Error(body?.error ?? fallback);
}

export async function getApiKeys(): Promise<ApiKeyListResponse> {
  const r = await apiFetch(BASE);
  if (!r.ok) await readError(r, 'API キーの取得に失敗しました');
  return r.json();
}

export async function createApiKey(input: CreateApiKeyInput): Promise<CreatedApiKey> {
  const r = await apiFetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
  if (!r.ok) await readError(r, 'API キーの発行に失敗しました');
  return r.json();
}

export async function renameApiKey(id: string, name: string): Promise<ApiKeySummary> {
  const r = await apiFetch(`${BASE}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  if (!r.ok) await readError(r, 'API キーの名前変更に失敗しました');
  return r.json();
}

export async function revokeApiKey(id: string): Promise<void> {
  const r = await apiFetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!r.ok) await readError(r, 'API キーの失効に失敗しました');
}
