import { useState, useEffect, useCallback, useMemo, type ReactNode } from 'react';
import type { AuthUser, SetupInput } from '../services/auth';
import {
  getCurrentUser,
  getSetupStatus,
  login as apiLogin,
  logout as apiLogout,
  completeSetup as apiCompleteSetup
} from '../services/auth';
import { AuthContext } from './AuthContext';
import { clearUserScopedCaches } from '../utils/userScopedCaches';

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(true);

  // 「独立 await は Promise.all」規約の意図的な例外: セットアップ状態は未ログインのときしか
  // 使わないため、セットアップ済み（＝通常運用の全ユーザー）の経路にリクエストを1本増やさない
  // よう直列にする。loading は setup 状態が確定するまで true のまま（画面のちらつき防止）。
  useEffect(() => {
    (async () => {
      const u = await getCurrentUser();
      setUser(u);
      if (!u) setNeedsSetup(await getSetupStatus());
    })().finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const handler = () => setUser(null);
    window.addEventListener('auth:unauthorized', handler);
    return () => window.removeEventListener('auth:unauthorized', handler);
  }, []);

  // ログイン・ログアウトはページリロードを伴わないため、ユーザー単位の
  // モジュールキャッシュ（ビューア設定・カスタムビュー・一覧）を明示的に捨てる
  const login = useCallback(async (username: string, password: string) => {
    const u = await apiLogin(username, password);
    clearUserScopedCaches();
    setUser(u);
  }, []);

  const completeSetup = useCallback(async (input: SetupInput) => {
    const u = await apiCompleteSetup(input);
    clearUserScopedCaches();
    setNeedsSetup(false);
    setUser(u);
  }, []);

  const logout = useCallback(async () => {
    await apiLogout();
    clearUserScopedCaches();
    setUser(null);
  }, []);

  // role 参照が増えるため value の毎レンダー再生成をやめる（react-performance 規約）
  const value = useMemo(
    () => ({
      user,
      isAdmin: user?.role === 'admin',
      loading,
      needsSetup,
      login,
      logout,
      completeSetup
    }),
    [user, loading, needsSetup, login, logout, completeSetup]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
