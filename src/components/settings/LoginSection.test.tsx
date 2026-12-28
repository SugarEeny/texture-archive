import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginSection } from './LoginSection';
import { useAuth } from '@/contexts/AuthContext';
import { changePassword } from '@/services/auth';

vi.mock('@/contexts/AuthContext');
vi.mock('@/services/auth');

const fill = async (
  user: ReturnType<typeof userEvent.setup>,
  current: string,
  next: string,
  confirm: string
) => {
  await user.type(screen.getByLabelText('現在のパスワード'), current);
  await user.type(screen.getByLabelText('新しいパスワード'), next);
  await user.type(screen.getByLabelText('新しいパスワード（確認）'), confirm);
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 'u1', username: 'alice', role: 'user' },
    isAdmin: false,
    loading: false,
    needsSetup: false,
    login: vi.fn(),
    logout: vi.fn(),
    completeSetup: vi.fn()
  });
  vi.mocked(changePassword).mockResolvedValue(undefined);
});

describe('LoginSection', () => {
  it('ログイン中のユーザー名と権限を表示する', () => {
    render(<LoginSection />);
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(screen.getByText('一般')).toBeInTheDocument();
  });

  it('未入力では送信できない', () => {
    render(<LoginSection />);
    expect(screen.getByRole('button', { name: '変更する' })).toBeDisabled();
  });

  it('確認欄が一致しないとエラーを出し送信できない', async () => {
    const user = userEvent.setup();
    render(<LoginSection />);
    await fill(user, 'oldpassword', 'newpassword1', 'different123');

    expect(screen.getByText('パスワードが一致しません')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '変更する' })).toBeDisabled();
  });

  it('8文字未満は送信できない', async () => {
    const user = userEvent.setup();
    render(<LoginSection />);
    await fill(user, 'oldpassword', 'short', 'short');

    expect(screen.getByRole('button', { name: '変更する' })).toBeDisabled();
  });

  it('正しく入力すると changePassword を呼び完了メッセージを出す', async () => {
    const user = userEvent.setup();
    render(<LoginSection />);
    await fill(user, 'oldpassword', 'newpassword1', 'newpassword1');
    await user.click(screen.getByRole('button', { name: '変更する' }));

    await waitFor(() => expect(changePassword).toHaveBeenCalledWith('oldpassword', 'newpassword1'));
    expect(
      await screen.findByText('パスワードを変更しました。他の端末のログインは無効になりました。')
    ).toBeInTheDocument();
  });

  it('サーバーエラーはメッセージとして表示する', async () => {
    vi.mocked(changePassword).mockRejectedValue(new Error('現在のパスワードが正しくありません'));
    const user = userEvent.setup();
    render(<LoginSection />);
    await fill(user, 'wrongpassword', 'newpassword1', 'newpassword1');
    await user.click(screen.getByRole('button', { name: '変更する' }));

    expect(await screen.findByText('現在のパスワードが正しくありません')).toBeInTheDocument();
  });
});
