// Context 定義と hook のみ（Provider は AuthProvider.tsx。react-refresh 対応で分離）
import { createContext, useContext } from 'react';
import type { AuthUser, SetupInput } from '../services/auth';

export interface AuthContextValue {
  user: AuthUser | null;
  /** 書き込み系 UI の出し分けに使う。認可の実体はサーバー側の requireAdmin */
  isAdmin: boolean;
  loading: boolean;
  /** users が0件で初回セットアップ待ち。未ログイン時に AuthGate が SetupPage を出す判断に使う */
  needsSetup: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  completeSetup: (input: SetupInput) => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
