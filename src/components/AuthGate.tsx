import type { ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { BrandLoading } from './common/BrandLoading';
import LoginPage from '../pages/LoginPage';
import SetupPage from '../pages/SetupPage';

interface AuthGateProps {
  children: ReactNode;
}

export function AuthGate({ children }: AuthGateProps) {
  const { user, loading, needsSetup } = useAuth();

  if (loading) {
    return (
      <div className='min-h-screen flex items-center justify-center bg-background text-muted-foreground'>
        <BrandLoading />
      </div>
    );
  }

  // AuthGate は RouterProvider の外側にいるので、未認証時は router のルートへ到達できない。
  // 初回セットアップ画面の出し分けはここでしか行えない
  if (!user) {
    return needsSetup ? <SetupPage /> : <LoginPage />;
  }

  return <>{children}</>;
}
