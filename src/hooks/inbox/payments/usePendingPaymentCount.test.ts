import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('../../../services/api', () => ({
  api: { getPendingPaymentCount: vi.fn() }
}));

import { api } from '../../../services/api';
import { usePendingPaymentCount } from './usePendingPaymentCount';

const mockCount = vi.mocked(api.getPendingPaymentCount);

beforeEach(() => vi.clearAllMocks());

describe('usePendingPaymentCount', () => {
  it('取れるまでは null、取れたら件数（0 は 0 のまま。隠すのは表示側）', async () => {
    mockCount.mockResolvedValue(0);
    const { result } = renderHook(() => usePendingPaymentCount());
    expect(result.current.count).toBeNull();
    await waitFor(() => expect(result.current.count).toBe(0));
  });

  it('失敗は黙って null（補助情報なので画面を壊さない）', async () => {
    mockCount.mockRejectedValue(new Error('403'));
    const { result } = renderHook(() => usePendingPaymentCount());
    await waitFor(() => expect(mockCount).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current.count).toBeNull();
  });

  it('reload() で取り直して件数を差し替える', async () => {
    mockCount.mockResolvedValueOnce(25).mockResolvedValueOnce(20);
    const { result } = renderHook(() => usePendingPaymentCount());
    await waitFor(() => expect(result.current.count).toBe(25));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.count).toBe(20));
  });

  it('取り直しが失敗したら前の件数を保つ', async () => {
    mockCount.mockResolvedValueOnce(25).mockRejectedValueOnce(new Error('x'));
    const { result } = renderHook(() => usePendingPaymentCount());
    await waitFor(() => expect(result.current.count).toBe(25));
    act(() => result.current.reload());
    await waitFor(() => expect(mockCount).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(result.current.count).toBe(25);
  });
});
