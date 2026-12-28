const AUTH_BASE = '/api/auth';
const SETUP_BASE = '/api/setup';

export type UserRole = 'admin' | 'user';

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const res = await fetch(`${AUTH_BASE}/me`, { credentials: 'include' });
  if (res.status === 401) return null;
  if (!res.ok) return null;
  const data = await res.json();
  return data.user as AuthUser;
}

export async function login(username: string, password: string): Promise<AuthUser> {
  const res = await fetch(`${AUTH_BASE}/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 429)
      throw new Error('ログイン試行回数が多すぎます。しばらく後にお試しください。');
    throw new Error(data.error || 'ログインに失敗しました');
  }
  return data.user as AuthUser;
}

export interface SetupInput {
  token: string;
  username: string;
  password: string;
}

/**
 * 初回セットアップが必要か（users が0件か）を返す。
 * 失敗しても throw せず false を返す: セットアップ済みの通常運用でこの API が落ちても、
 * ログイン画面だけは必ず出したいため（起動を止める理由にはならない）。
 */
export async function getSetupStatus(): Promise<boolean> {
  try {
    const res = await fetch(`${SETUP_BASE}/status`, { credentials: 'include' });
    if (!res.ok) return false;
    const data = await res.json();
    return data.needsSetup === true;
  } catch {
    return false;
  }
}

/** ワンタイムトークンで初回 admin を作成する。成功するとセッション Cookie が張られる */
export async function completeSetup(input: SetupInput): Promise<AuthUser> {
  const res = await fetch(SETUP_BASE, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 429) throw new Error('試行回数が多すぎます。しばらく後にお試しください。');
    throw new Error(data.error || 'セットアップに失敗しました');
  }
  return data.user as AuthUser;
}

export async function logout(): Promise<void> {
  await fetch(`${AUTH_BASE}/logout`, { method: 'POST', credentials: 'include' });
}

/** 成功すると自分以外の全セッションが失効する（現在の端末のログインは維持される） */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const res = await fetch(`${AUTH_BASE}/password`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword })
  });
  if (res.ok) return;
  const data = await res.json().catch(() => ({}));
  throw new Error(data.error || 'パスワードの変更に失敗しました');
}

/** セッション一覧の1件。id は先頭数文字のみ（完全な id は資格情報なので返らない） */
export interface SessionSummary {
  id: string;
  current: boolean;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastAccessedAt: string;
  expiresAt: string;
}

export async function getSessions(): Promise<SessionSummary[]> {
  const res = await fetch(`${AUTH_BASE}/sessions`, { credentials: 'include' });
  if (!res.ok) throw new Error('セッション一覧の取得に失敗しました');
  return res.json();
}

/** 他端末のセッションを失効させる。現在のセッションは対象外（サーバー側で 400） */
export async function revokeSession(idPrefix: string): Promise<void> {
  const res = await fetch(`${AUTH_BASE}/sessions/${idPrefix}`, {
    method: 'DELETE',
    credentials: 'include'
  });
  if (res.ok) return;
  const data = await res.json().catch(() => ({}));
  throw new Error(data.error || 'セッションの失効に失敗しました');
}
