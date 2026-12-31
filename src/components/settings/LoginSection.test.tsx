import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('パスワード欄と同じ form に、自動入力の行き先になるユーザー名欄を置く', () => {
    render(<LoginSection />);
    const form = screen.getByLabelText<HTMLInputElement>('現在のパスワード').form;
    const username = form?.querySelector('input[autocomplete="username"]');

    expect(username).toHaveValue('alice');
    // 画面には出さないので、Tab の移動先にもしない
    expect(username).toHaveAttribute('tabindex', '-1');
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

  it('Enter でも送信できる', async () => {
    const user = userEvent.setup();
    render(<LoginSection />);
    await fill(user, 'oldpassword', 'newpassword1', 'newpassword1');
    await user.keyboard('{Enter}');

    await waitFor(() => expect(changePassword).toHaveBeenCalledWith('oldpassword', 'newpassword1'));
  });

  it('入力がそろわない間は、form が送信されても変更しない', async () => {
    const user = userEvent.setup();
    render(<LoginSection />);
    await fill(user, 'oldpassword', 'newpassword1', 'different123');
    // パスワード管理ソフトは、無効なボタンを通さず form を直接送信することがある
    fireEvent.submit(screen.getByLabelText<HTMLInputElement>('現在のパスワード').form!);

    expect(changePassword).not.toHaveBeenCalled();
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
