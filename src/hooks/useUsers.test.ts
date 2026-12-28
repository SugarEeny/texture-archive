import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useUsers } from './useUsers';
import { api } from '../services/api';
import type { ManagedUser } from '../services/api';

vi.mock('../services/api', () => ({
  api: {
    getUsers: vi.fn(),
    createUser: vi.fn(),
    updateUser: vi.fn(),
    deleteUser: vi.fn()
  }
}));

const makeUser = (over: Partial<ManagedUser> = {}): ManagedUser => ({
  id: 'u1',
  username: 'alice',
  role: 'user',
  disabledAt: null,
  maturityAllows: [],
  allowUnratedContent: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over
});

beforeEach(() => {
  // 呼び出し回数を検証するため、テストごとにカウンタをリセットする
  vi.clearAllMocks();
  vi.mocked(api.getUsers).mockResolvedValue([makeUser()]);
  vi.mocked(api.createUser).mockResolvedValue(makeUser({ id: 'u2', username: 'bob' }));
  vi.mocked(api.updateUser).mockResolvedValue(makeUser());
  vi.mocked(api.deleteUser).mockResolvedValue(undefined);
});

describe('useUsers', () => {
  it('マウント時に一覧を取得する', async () => {
    const { result } = renderHook(() => useUsers());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.users).toHaveLength(1);
    expect(api.getUsers).toHaveBeenCalled();
  });

  it('作成後に再取得する', async () => {
    const { result } = renderHook(() => useUsers());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.createUser({ username: 'bob', password: 'bobpassword' });
    });
    expect(api.createUser).toHaveBeenCalledWith({ username: 'bob', password: 'bobpassword' });
    expect(api.getUsers).toHaveBeenCalledTimes(2);
  });

  it('更新後に再取得する', async () => {
    const { result } = renderHook(() => useUsers());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.updateUser('u1', { disabled: true });
    });
    expect(api.updateUser).toHaveBeenCalledWith('u1', { disabled: true });
    expect(api.getUsers).toHaveBeenCalledTimes(2);
  });

  it('削除後に再取得する', async () => {
    const { result } = renderHook(() => useUsers());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.deleteUser('u1');
    });
    expect(api.deleteUser).toHaveBeenCalledWith('u1');
    expect(api.getUsers).toHaveBeenCalledTimes(2);
  });

  // 409（最後の admin 等）はページ側でメッセージ表示するため、フックは握りつぶさない
  it('API エラーは呼び出し元へ伝播する', async () => {
    vi.mocked(api.deleteUser).mockRejectedValue(new Error('最後の管理者は削除できません'));
    const { result } = renderHook(() => useUsers());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await expect(result.current.deleteUser('u1')).rejects.toThrow('最後の管理者は削除できません');
  });
});
