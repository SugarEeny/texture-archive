import { CLIENT_ID_HEADER } from '../types/serverEvents';
import { getClientId } from '../utils/clientId';

/**
 * API クライアントが投げるエラー。HTTP status を保持する。
 * `Error` のサブクラスなので、`e instanceof Error` / `e.message` で見ている既存の catch 側はそのまま動く。
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** サーバが `error` 以外に返した付随情報（例: DELETE 409 の usageCount） */
    readonly detail?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** 書き込みにだけ発信元の印を付ける。plain object は plain object のまま返す */
function withClientId(headers: HeadersInit | undefined): HeadersInit {
  const id = getClientId();
  if (headers instanceof Headers) {
    const copy = new Headers(headers);
    copy.set(CLIENT_ID_HEADER, id);
    return copy;
  }
  if (Array.isArray(headers)) return [...headers, [CLIENT_ID_HEADER, id]];
  return { ...headers, [CLIENT_ID_HEADER]: id };
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const next: RequestInit = WRITE_METHODS.has(method)
    ? { ...init, headers: withClientId(init?.headers) }
    : { ...init };
  const response = await fetch(input, { ...next, credentials: 'include' });
  if (response.status === 401) {
    window.dispatchEvent(new CustomEvent('auth:unauthorized'));
  }
  return response;
}
