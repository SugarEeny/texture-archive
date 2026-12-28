import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AuthGate } from './AuthGate';
import { useAuth } from '../contexts/AuthContext';
import type { AuthContextValue } from '../contexts/AuthContext';

vi.mock('../contexts/AuthContext');
vi.mock('../pages/LoginPage', () => ({ default: () => <div>LOGIN_PAGE</div> }));
vi.mock('../pages/SetupPage', () => ({ default: () => <div>SETUP_PAGE</div> }));

const setAuth = (over: Partial<AuthContextValue>) => {
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    isAdmin: false,
    loading: false,
    needsSetup: false,
    login: vi.fn(),
    logout: vi.fn(),
    completeSetup: vi.fn(),
    ...over
  });
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AuthGate', () => {
  it('読み込み中はロゴの読み込み表示だけを出し、本体もログイン画面も出さない', () => {
    setAuth({ loading: true, needsSetup: true });
    const { container } = render(
      <AuthGate>
        <div>APP</div>
      </AuthGate>
    );
    expect(screen.getByText('読み込み中...')).toBeInTheDocument();
    expect(container.querySelector('[data-slot="brand-spinner"]')).toHaveAttribute(
      'data-variant',
      'full'
    );
    expect(screen.queryByText('APP')).not.toBeInTheDocument();
    expect(screen.queryByText('SETUP_PAGE')).not.toBeInTheDocument();
  });

  // AuthGate は RouterProvider の外側にいるため、/setup ルートでは未認証時に到達できない。
  // 初回セットアップの分岐はここに置くしかない
  it('未ログインで初回セットアップが必要ならセットアップ画面を出す', () => {
    setAuth({ user: null, needsSetup: true });
    render(
      <AuthGate>
        <div>APP</div>
      </AuthGate>
    );
    expect(screen.getByText('SETUP_PAGE')).toBeInTheDocument();
    expect(screen.queryByText('LOGIN_PAGE')).not.toBeInTheDocument();
  });

  it('未ログインでセットアップ済みならログイン画面を出す', () => {
    setAuth({ user: null, needsSetup: false });
    render(
      <AuthGate>
        <div>APP</div>
      </AuthGate>
    );
    expect(screen.getByText('LOGIN_PAGE')).toBeInTheDocument();
    expect(screen.queryByText('SETUP_PAGE')).not.toBeInTheDocument();
  });

  it('ログイン済みなら children を描画する', () => {
    setAuth({ user: { id: 'u1', username: 'admin', role: 'admin' }, isAdmin: true });
    render(
      <AuthGate>
        <div>APP</div>
      </AuthGate>
    );
    expect(screen.getByText('APP')).toBeInTheDocument();
    expect(screen.queryByText('LOGIN_PAGE')).not.toBeInTheDocument();
  });
});
