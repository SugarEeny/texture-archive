import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api')>();
  return { ...actual, api: { ...actual.api, getUsers: vi.fn() } };
});

import { api } from '../../services/api';
import { UserFilterSelect } from './UserFilterSelect';
import type { ManagedUser } from '../../services/api/usersApi';

const getUsers = vi.mocked(api.getUsers);

function user(id: string, username: string): ManagedUser {
  return {
    id,
    username,
    role: 'user',
    disabledAt: null,
    maturityAllows: [],
    allowUnratedContent: true,
    createdAt: '',
    updatedAt: ''
  };
}

beforeEach(() => {
  getUsers.mockReset();
});

describe('UserFilterSelect', () => {
  it('すべて / 各ユーザーを選べる。選ぶとユーザー id を渡す', async () => {
    getUsers.mockResolvedValue([user('u1', 'alice'), user('u2', 'bob')]);
    const onChange = vi.fn();
    render(<UserFilterSelect value={undefined} onChange={onChange} />);
    await waitFor(() => expect(getUsers).toHaveBeenCalled());

    await userEvent.click(screen.getByRole('combobox', { name: 'ユーザー' }));
    expect(await screen.findByRole('option', { name: 'alice' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: 'bob' }));
    expect(onChange).toHaveBeenCalledWith('u2');
  });

  it('「すべて」を選ぶと undefined を渡す', async () => {
    getUsers.mockResolvedValue([user('u1', 'alice')]);
    const onChange = vi.fn();
    render(<UserFilterSelect value='u1' onChange={onChange} />);
    await userEvent.click(screen.getByRole('combobox', { name: 'ユーザー' }));
    await userEvent.click(await screen.findByRole('option', { name: 'すべて' }));
    expect(onChange).toHaveBeenCalledWith(undefined);
  });

  it('一覧の取得に失敗しても落ちない（「すべて」だけ選べる）', async () => {
    getUsers.mockImplementation(() => Promise.reject(new Error('403')));
    render(<UserFilterSelect value={undefined} onChange={vi.fn()} />);
    await waitFor(() => expect(getUsers).toHaveBeenCalled());
    expect(screen.getByRole('combobox', { name: 'ユーザー' })).toHaveTextContent('すべて');
  });
});
