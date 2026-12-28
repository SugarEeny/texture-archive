import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSubscriptionContracts } from './useSubscriptionContracts';
import { api } from '../services/api';
import type { SubscriptionContract } from '../services/api';

vi.mock('../services/api');

const mockContracts: SubscriptionContract[] = [
  {
    id: 1,
    targetKind: 'plan',
    targetId: 3,
    targetName: '作者A / プレミアム',
    planId: 3,
    platformId: null,
    planArchived: false,
    amount: 500,
    currency: 'JPY',
    baseAmount: 500,
    baseCurrency: 'JPY',
    cycle: 'monthly',
    startedAt: '2026-03-01',
    endedAt: null,
    note: null,
    source: 'manual',
    externalRef: null,
    paymentCount: 0
  },
  {
    id: 2,
    targetKind: 'platform',
    targetId: 7,
    targetName: 'サンプルサブスクA',
    planId: null,
    platformId: 7,
    planArchived: false,
    amount: 980,
    currency: 'JPY',
    baseAmount: 980,
    baseCurrency: 'JPY',
    cycle: 'monthly',
    startedAt: '2025-01-01',
    endedAt: '2025-12-31',
    note: null,
    source: 'manual',
    externalRef: null,
    paymentCount: 0
  }
];

/** PUT は全項目の置き換えなので、更新でも作成と同じ形を送る */
const FULL_INPUT = {
  planId: 3,
  platformId: null,
  amount: 500,
  cycle: 'monthly' as const,
  startedAt: '2026-03-01',
  endedAt: '2026-06-30',
  note: null
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getSubscriptionContracts).mockResolvedValue(mockContracts);
  vi.mocked(api.createSubscriptionContract).mockResolvedValue(mockContracts[0]);
  vi.mocked(api.updateSubscriptionContract).mockResolvedValue(mockContracts[0]);
  vi.mocked(api.deleteSubscriptionContract).mockResolvedValue(undefined);
});

describe('useSubscriptionContracts', () => {
  it('初期状態は contracts=[] isLoading=true', async () => {
    const { result } = renderHook(() => useSubscriptionContracts());
    expect(result.current.contracts).toEqual([]);
    expect(result.current.isLoading).toBe(true);
    await act(async () => {}); // 非同期 state 更新を flush
  });

  it('マウント後に getSubscriptionContracts が呼ばれる', async () => {
    const { result } = renderHook(() => useSubscriptionContracts());
    await act(async () => {});
    expect(api.getSubscriptionContracts).toHaveBeenCalledTimes(1);
    expect(result.current.contracts).toEqual(mockContracts);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('createContract を呼ぶと API が呼ばれ再取得される', async () => {
    const { result } = renderHook(() => useSubscriptionContracts());
    await act(async () => {
      await result.current.createContract({
        planId: 3,
        amount: 500,
        cycle: 'monthly',
        startedAt: '2026-03-01'
      });
    });
    expect(api.createSubscriptionContract).toHaveBeenCalledWith({
      planId: 3,
      amount: 500,
      cycle: 'monthly',
      startedAt: '2026-03-01'
    });
    expect(api.getSubscriptionContracts).toHaveBeenCalledTimes(2);
  });

  it('updateContract を呼ぶと API が呼ばれ再取得される', async () => {
    const { result } = renderHook(() => useSubscriptionContracts());
    await act(async () => {
      await result.current.updateContract(1, FULL_INPUT);
    });
    expect(api.updateSubscriptionContract).toHaveBeenCalledWith(1, FULL_INPUT);
    expect(api.getSubscriptionContracts).toHaveBeenCalledTimes(2);
  });

  it('deleteContract を呼ぶと API が呼ばれ再取得される', async () => {
    const { result } = renderHook(() => useSubscriptionContracts());
    await act(async () => {
      await result.current.deleteContract(2);
    });
    expect(api.deleteSubscriptionContract).toHaveBeenCalledWith(2);
    expect(api.getSubscriptionContracts).toHaveBeenCalledTimes(2);
  });

  // 契約 API は admin 限定で、非 admin は GET すら 403。
  // 握り潰すと「契約が0件」と見分けが付かないので理由を持ち帰る
  it('取得に失敗したら error に理由が入り、読み込みも終わる', async () => {
    vi.mocked(api.getSubscriptionContracts).mockRejectedValue(
      new Error('この操作には管理者権限が必要です')
    );
    const { result } = renderHook(() => useSubscriptionContracts());
    await act(async () => {});
    expect(result.current.error).toBe('この操作には管理者権限が必要です');
    expect(result.current.contracts).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });

  // 期間重複(409)・排他違反(400) はダイアログ側で出すので、握り潰さず呼び出し側へ通す
  it('作成に失敗したら呼び出し側へ throw し、再取得しない', async () => {
    vi.mocked(api.createSubscriptionContract).mockRejectedValue(
      new Error('同じ対象の契約期間が重複しています')
    );
    const { result } = renderHook(() => useSubscriptionContracts());
    await act(async () => {});

    await expect(
      result.current.createContract({
        planId: 3,
        amount: 500,
        cycle: 'monthly',
        startedAt: '2026-03-01'
      })
    ).rejects.toThrow('同じ対象の契約期間が重複しています');
    expect(api.getSubscriptionContracts).toHaveBeenCalledTimes(1);
  });
});
