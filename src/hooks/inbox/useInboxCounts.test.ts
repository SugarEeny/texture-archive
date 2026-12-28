import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: { getInboxCounts: vi.fn() }
}));

import { api } from '../../services/api';
import { resetInboxCountsForTest, seedInboxCountsForTest } from '../../utils/inboxCountsStore';
import { useInboxCounts, useInboxCountsSnapshot } from './useInboxCounts';

const mockGet = vi.mocked(api.getInboxCounts);

beforeEach(() => {
  vi.clearAllMocks();
  resetInboxCountsForTest();
});

describe('useInboxCounts', () => {
  it('マウントで取り、最初は null', async () => {
    mockGet.mockResolvedValue({ metadata: 1, creators: 3, publishers: 0 });
    const { result } = renderHook(() => useInboxCounts());
    expect(result.current.counts).toBeNull();
    await waitFor(() =>
      expect(result.current.counts).toEqual({ metadata: 1, creators: 3, publishers: 0 })
    );
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('取得済みでもマウントで取り直し、取得済みの値は先に見える', async () => {
    seedInboxCountsForTest({ metadata: 9, creators: 9, publishers: 0 });
    mockGet.mockResolvedValue({ metadata: 1, creators: 3, publishers: 0 });
    const { result } = renderHook(() => useInboxCounts());
    expect(result.current.counts?.creators).toBe(9);
    await waitFor(() => expect(result.current.counts?.creators).toBe(3));
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('失敗は黙って null のまま', async () => {
    mockGet.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useInboxCounts());
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current.counts).toBeNull();
  });

  it('reload で取り直す。取り直しが失敗したら前の件数を保つ', async () => {
    mockGet.mockResolvedValueOnce({ metadata: 1, creators: 3, publishers: 0 });
    const { result } = renderHook(() => useInboxCounts());
    await waitFor(() => expect(result.current.counts?.creators).toBe(3));
    mockGet.mockResolvedValueOnce({ metadata: 0, creators: 1, publishers: 0 });
    act(() => void result.current.reload());
    await waitFor(() => expect(result.current.counts?.creators).toBe(1));
    mockGet.mockRejectedValueOnce(new Error('x'));
    act(() => void result.current.reload());
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(3));
    await act(async () => {});
    expect(result.current.counts?.creators).toBe(1);
  });
});

describe('useInboxCountsSnapshot', () => {
  it('enabled=false なら通信せず null', async () => {
    const { result } = renderHook(() => useInboxCountsSnapshot(false));
    await act(async () => {});
    expect(mockGet).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });

  it('enabled=true なら ensure して値を返す', async () => {
    mockGet.mockResolvedValue({ metadata: 1, creators: 3, publishers: 0 });
    const { result } = renderHook(() => useInboxCountsSnapshot(true));
    await waitFor(() => expect(result.current?.creators).toBe(3));
    expect(mockGet).toHaveBeenCalledTimes(1);
  });
});
