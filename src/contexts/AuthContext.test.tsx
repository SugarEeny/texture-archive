import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from './AuthProvider';
import { useAuth } from './AuthContext';
import * as authService from '../services/auth';

vi.mock('../services/auth');

const SETUP_INPUT = { token: 'tok', username: 'admin', password: 'password123' };

function TestConsumer() {
  const { user, loading, needsSetup, login, logout, completeSetup } = useAuth();
  if (loading) return <div>loading</div>;
  // needsSetup はログイン後も観測できる位置に置く。`!user` の中に入れると
  // completeSetup 後の値を検証できず、setNeedsSetup(false) を消しても
  // テストが通ってしまう（ログアウトでセットアップ画面に戻る退行を見逃す）
  return (
    <div>
      <span data-testid='needs-setup'>{needsSetup ? 'yes' : 'no'}</span>
      {user ? (
        <>
          <span data-testid='username'>{user.username}</span>
          <button onClick={logout}>logout-btn</button>
        </>
      ) : (
        <>
          <button onClick={() => login('admin', 'pass')}>login-btn</button>
          <button onClick={() => completeSetup(SETUP_INPUT)}>setup-btn</button>
        </>
      )}
    </div>
  );
}

function Wrapper() {
  return (
    <AuthProvider>
      <TestConsumer />
    </AuthProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authService.getSetupStatus).mockResolvedValue(false);
});

describe('AuthProvider', () => {
  it('マウント時に getCurrentUser を呼んでユーザーを設定する', async () => {
    vi.mocked(authService.getCurrentUser).mockResolvedValue({
      id: '1',
      username: 'admin',
      role: 'admin' as const
    });
    render(<Wrapper />);
    expect(screen.getByText('loading')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('username')).toHaveTextContent('admin'));
  });

  it('getCurrentUser が null ならログインフォームを表示する', async () => {
    vi.mocked(authService.getCurrentUser).mockResolvedValue(null);
    render(<Wrapper />);
    await waitFor(() => expect(screen.getByText('login-btn')).toBeInTheDocument());
  });

  it('login 成功後にユーザーが設定される', async () => {
    vi.mocked(authService.getCurrentUser).mockResolvedValue(null);
    vi.mocked(authService.login).mockResolvedValue({
      id: '1',
      username: 'admin',
      role: 'admin' as const
    });
    render(<Wrapper />);
    await waitFor(() => screen.getByText('login-btn'));
    await act(async () => {
      await userEvent.click(screen.getByText('login-btn'));
    });
    expect(screen.getByTestId('username')).toHaveTextContent('admin');
  });

  it('logout 後にユーザーが null になる', async () => {
    vi.mocked(authService.getCurrentUser).mockResolvedValue({
      id: '1',
      username: 'admin',
      role: 'admin' as const
    });
    vi.mocked(authService.logout).mockResolvedValue();
    render(<Wrapper />);
    await waitFor(() => screen.getByText('logout-btn'));
    await act(async () => {
      await userEvent.click(screen.getByText('logout-btn'));
    });
    expect(screen.getByText('login-btn')).toBeInTheDocument();
  });

  it('未ログインで needsSetup=true ならセットアップが必要と伝える', async () => {
    vi.mocked(authService.getCurrentUser).mockResolvedValue(null);
    vi.mocked(authService.getSetupStatus).mockResolvedValue(true);
    render(<Wrapper />);
    await waitFor(() => expect(screen.getByTestId('needs-setup')).toHaveTextContent('yes'));
  });

  it('未ログインで needsSetup=false ならセットアップ不要と伝える', async () => {
    vi.mocked(authService.getCurrentUser).mockResolvedValue(null);
    vi.mocked(authService.getSetupStatus).mockResolvedValue(false);
    render(<Wrapper />);
    await waitFor(() => expect(screen.getByTestId('needs-setup')).toHaveTextContent('no'));
  });

  // セットアップ済みの通常経路にリクエストを1本増やさないための意図的な直列化
  it('ログイン済みなら getSetupStatus を呼ばない', async () => {
    vi.mocked(authService.getCurrentUser).mockResolvedValue({
      id: '1',
      username: 'admin',
      role: 'admin' as const
    });
    render(<Wrapper />);
    await waitFor(() => screen.getByTestId('username'));
    expect(authService.getSetupStatus).not.toHaveBeenCalled();
  });

  it('completeSetup 成功後にユーザーが設定されセットアップ要求が消える', async () => {
    vi.mocked(authService.getCurrentUser).mockResolvedValue(null);
    vi.mocked(authService.getSetupStatus).mockResolvedValue(true);
    vi.mocked(authService.completeSetup).mockResolvedValue({
      id: '1',
      username: 'admin',
      role: 'admin' as const
    });
    render(<Wrapper />);
    await waitFor(() => screen.getByText('setup-btn'));
    await act(async () => {
      await userEvent.click(screen.getByText('setup-btn'));
    });
    expect(authService.completeSetup).toHaveBeenCalledWith(SETUP_INPUT);
    expect(screen.getByTestId('username')).toHaveTextContent('admin');
    // needsSetup を落とし忘れると、セットアップ直後にログアウトした管理者へ
    // ログイン画面でなくセットアップ画面が出る（送信しても 409 が返るだけで詰まる）
    expect(screen.getByTestId('needs-setup')).toHaveTextContent('no');
  });

  it('セットアップ直後にログアウトするとログイン画面側に戻る（セットアップ画面に張り付かない）', async () => {
    vi.mocked(authService.getCurrentUser).mockResolvedValue(null);
    vi.mocked(authService.getSetupStatus).mockResolvedValue(true);
    vi.mocked(authService.completeSetup).mockResolvedValue({
      id: '1',
      username: 'admin',
      role: 'admin' as const
    });
    vi.mocked(authService.logout).mockResolvedValue(undefined);
    render(<Wrapper />);
    await waitFor(() => screen.getByText('setup-btn'));
    await act(async () => {
      await userEvent.click(screen.getByText('setup-btn'));
    });
    await act(async () => {
      await userEvent.click(screen.getByText('logout-btn'));
    });
    expect(screen.getByText('login-btn')).toBeInTheDocument();
    expect(screen.getByTestId('needs-setup')).toHaveTextContent('no');
  });

  it('auth:unauthorized イベントでユーザーが null になる', async () => {
    vi.mocked(authService.getCurrentUser).mockResolvedValue({
      id: '1',
      username: 'admin',
      role: 'admin' as const
    });
    render(<Wrapper />);
    await waitFor(() => screen.getByTestId('username'));
    act(() => {
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    });
    await waitFor(() => expect(screen.getByText('login-btn')).toBeInTheDocument());
  });
});
