import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockLogout = vi.fn();

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ logout: mockLogout })
}));

import { LogoutNavItem } from './LogoutNavItem';

describe('LogoutNavItem', () => {
  beforeEach(() => {
    mockLogout.mockClear();
  });

  it('「ログアウト」クリックで確認モーダルが表示される', async () => {
    render(<LogoutNavItem />);
    await userEvent.click(screen.getByText('ログアウト'));
    expect(screen.getByText('ログアウトしますか？')).toBeInTheDocument();
  });

  it('「キャンセル」でモーダルが閉じ、logout は呼ばれない', async () => {
    render(<LogoutNavItem />);
    await userEvent.click(screen.getByText('ログアウト'));
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(screen.queryByText('ログアウトしますか？')).toBeNull();
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('「ログアウト」確定で logout が1回呼ばれる', async () => {
    render(<LogoutNavItem />);
    await userEvent.click(screen.getByText('ログアウト'));
    await userEvent.click(screen.getByRole('button', { name: 'ログアウトする' }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });
});
