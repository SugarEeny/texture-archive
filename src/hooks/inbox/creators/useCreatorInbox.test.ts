import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('../../../services/api', () => ({
  api: { getInboxCreators: vi.fn() }
}));

import { api } from '../../../services/api';
import { useCreatorInbox } from './useCreatorInbox';

const mockGet = vi.mocked(api.getInboxCreators);
const resp = (n: number) => ({
  items: Array.from({ length: n }, (_, i) => ({ externalId: `c${i}` }))
});

beforeEach(() => vi.clearAllMocks());

describe('useCreatorInbox', () => {
  it('マウントで 1 回取り、読み込み中 → 一覧', async () => {
    mockGet.mockResolvedValue(resp(2) as never);
    const { result } = renderHook(() => useCreatorInbox());
    expect(result.current.isLoading).toBe(true);
    expect(result.current.items).toEqual([]);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.items).toHaveLength(2);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('reload で取り直し、その間は前の一覧を保つ', async () => {
    mockGet.mockResolvedValueOnce(resp(2) as never);
    const { result } = renderHook(() => useCreatorInbox());
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    mockGet.mockResolvedValueOnce(resp(1) as never);
    act(() => result.current.reload());
    expect(result.current.items).toHaveLength(2);
    await waitFor(() => expect(result.current.items).toHaveLength(1));
  });

  it('失敗は error に出す', async () => {
    mockGet.mockRejectedValue(new Error('権限がありません'));
    const { result } = renderHook(() => useCreatorInbox());
    await waitFor(() => expect(result.current.error).toBe('権限がありません'));
    expect(result.current.items).toEqual([]);
  });

  it('refresh は取り直しの失敗で reject する（帯を戻すため）', async () => {
    mockGet.mockResolvedValueOnce(resp(2) as never);
    const { result } = renderHook(() => useCreatorInbox());
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    mockGet.mockRejectedValueOnce(new Error('通信に失敗しました'));
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.refresh();
    });
    await act(() => expect(done).rejects.toThrow('通信に失敗しました'));
  });
});
