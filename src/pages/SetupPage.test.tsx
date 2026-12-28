import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SetupPage from './SetupPage';
import { useAuth } from '../contexts/AuthContext';

vi.mock('../contexts/AuthContext');

const completeSetup = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  completeSetup.mockResolvedValue(undefined);
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    isAdmin: false,
    loading: false,
    needsSetup: true,
    login: vi.fn(),
    logout: vi.fn(),
    completeSetup
  });
});

const fill = async (
  user: ReturnType<typeof userEvent.setup>,
  values: { token?: string; username?: string; password?: string; confirm?: string } = {}
) => {
  const { token = 'tok-123', username = 'admin', password = 'password123' } = values;
  const confirm = values.confirm ?? password;
  await user.type(screen.getByLabelText('セットアップトークン'), token);
  await user.type(screen.getByLabelText('ユーザー名'), username);
  await user.type(screen.getByLabelText('パスワード'), password);
  await user.type(screen.getByLabelText('パスワード（確認）'), confirm);
};

const submitButton = () => screen.getByRole('button', { name: '管理者アカウントを作成' });

describe('SetupPage', () => {
  it('入力して送信すると completeSetup を呼ぶ', async () => {
    const user = userEvent.setup();
    render(<SetupPage />);

    await fill(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(completeSetup).toHaveBeenCalledWith({
        token: 'tok-123',
        username: 'admin',
        password: 'password123'
      })
    );
  });

  it('パスワードが一致しないと送信できず不一致を知らせる', async () => {
    const user = userEvent.setup();
    render(<SetupPage />);

    await fill(user, { confirm: 'password124' });

    expect(screen.getByText('パスワードが一致しません')).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('パスワードが8文字未満だと送信できない', async () => {
    const user = userEvent.setup();
    render(<SetupPage />);

    await fill(user, { password: 'short7c' });

    expect(submitButton()).toBeDisabled();
  });

  it('セットアップに失敗したらサーバーのメッセージを表示する', async () => {
    completeSetup.mockRejectedValue(new Error('セットアップトークンが正しくありません'));
    const user = userEvent.setup();
    render(<SetupPage />);

    await fill(user);
    await user.click(submitButton());

    expect(await screen.findByText('セットアップトークンが正しくありません')).toBeInTheDocument();
  });

  // トークンの在り処が分からないと詰むため、画面上に必ず出す
  it('トークンの入手先を案内する', () => {
    render(<SetupPage />);
    expect(screen.getByText(/data\/setup-token\.txt/)).toBeInTheDocument();
    expect(screen.getByText(/起動ログ/)).toBeInTheDocument();
  });
});
