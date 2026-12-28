import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PaymentProposalsResponse } from '../../../services/api/inboxPaymentsApi';

vi.mock('../../../services/api', () => ({
  api: { getPaymentProposals: vi.fn() }
}));

import { api } from '../../../services/api';
import { usePaymentProposals } from './usePaymentProposals';

const mockGet = vi.mocked(api.getPaymentProposals);

function response(name: string, creatorId: number | null = null): PaymentProposalsResponse {
  return {
    platform: 'サイト',
    payee: { externalId: name, name },
    today: '2026-03-20',
    creator: creatorId === null ? null : { id: creatorId, name: `作者${creatorId}` },
    match: null,
    creatorCandidates: [],
    payments: [],
    contracts: [],
    proposals: [],
    plans: [],
    collectedPlans: []
  };
}

beforeEach(() => vi.clearAllMocks());

describe('usePaymentProposals', () => {
  it('platform / payee が無ければ取らない', () => {
    const { result } = renderHook(() => usePaymentProposals(null, null));
    expect(mockGet).not.toHaveBeenCalled();
    expect(result.current.data).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('取得して data を返す。creatorId は渡したときだけ API に伝える', async () => {
    mockGet.mockResolvedValue(response('a'));
    const { result } = renderHook(() => usePaymentProposals('サイト', 'a'));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.data?.payee?.externalId).toBe('a'));
    expect(mockGet).toHaveBeenCalledWith('サイト', 'a', undefined);
  });

  it('creatorId が変わったら取り直す（同じなら取り直さない）', async () => {
    mockGet.mockImplementation(async (_p, name, id) => response(name, id ?? null));
    const { result, rerender } = renderHook(
      ({ creatorId }: { creatorId?: number }) => usePaymentProposals('サイト', 'a', creatorId),
      { initialProps: {} as { creatorId?: number } }
    );
    await waitFor(() => expect(result.current.data).not.toBeNull());
    rerender({ creatorId: 7 });
    await waitFor(() => expect(result.current.data?.creator?.id).toBe(7));
    expect(mockGet).toHaveBeenLastCalledWith('サイト', 'a', 7);
    rerender({ creatorId: 7 });
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it('支払先を素早く切り替えても、古い応答で上書きしない', async () => {
    let resolveA: (v: PaymentProposalsResponse) => void = () => {};
    mockGet.mockImplementationOnce(() => new Promise((r) => (resolveA = r)));
    mockGet.mockResolvedValueOnce(response('b'));
    const { result, rerender } = renderHook(
      ({ payee }: { payee: string }) => usePaymentProposals('サイト', payee),
      { initialProps: { payee: 'a' } }
    );
    rerender({ payee: 'b' });
    await waitFor(() => expect(result.current.data?.payee?.externalId).toBe('b'));
    await act(async () => resolveA(response('a')));
    expect(result.current.data?.payee?.externalId).toBe('b');
  });

  it('切り替えた直後は前の支払先の応答を返さず、読み込み中になる', async () => {
    mockGet.mockResolvedValueOnce(response('a'));
    let resolveB: (v: PaymentProposalsResponse) => void = () => {};
    mockGet.mockImplementationOnce(() => new Promise((r) => (resolveB = r)));
    const { result, rerender } = renderHook(
      ({ payee }: { payee: string }) => usePaymentProposals('サイト', payee),
      { initialProps: { payee: 'a' } }
    );
    await waitFor(() => expect(result.current.data).not.toBeNull());
    rerender({ payee: 'b' });
    expect(result.current.data).toBeNull();
    expect(result.current.isLoading).toBe(true);
    await act(async () => resolveB(response('b')));
    expect(result.current.data?.payee?.externalId).toBe('b');
  });

  it('reload() は同じ鍵で取り直し、その間は前の応答を保つ', async () => {
    mockGet.mockResolvedValueOnce(response('a'));
    const { result } = renderHook(() => usePaymentProposals('サイト', 'a'));
    await waitFor(() => expect(result.current.data).not.toBeNull());
    let resolve2: (v: PaymentProposalsResponse) => void = () => {};
    mockGet.mockImplementationOnce(() => new Promise((r) => (resolve2 = r)));
    act(() => result.current.reload());
    expect(result.current.data).not.toBeNull();
    expect(result.current.isLoading).toBe(false);
    await act(async () => resolve2({ ...response('a'), today: '2026-04-01' }));
    expect(result.current.data?.today).toBe('2026-04-01');
  });

  it('失敗は error に文言', async () => {
    mockGet.mockRejectedValue(new Error('取得できません'));
    const { result } = renderHook(() => usePaymentProposals('サイト', 'a'));
    await waitFor(() => expect(result.current.error).toBe('取得できません'));
    expect(result.current.isLoading).toBe(false);
  });
});
