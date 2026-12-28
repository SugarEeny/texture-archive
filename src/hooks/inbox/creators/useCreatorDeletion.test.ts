import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../../services/api', () => ({ api: { deleteInboxCreator: vi.fn() } }));
vi.mock('../../../utils/inboxCountsStore', () => ({
  refreshInboxCounts: vi.fn().mockResolvedValue(undefined)
}));

import { api } from '../../../services/api';
import { refreshInboxCounts } from '../../../utils/inboxCountsStore';
import { useCreatorDeletion, type CreatorDeleteRow } from './useCreatorDeletion';

const mockDelete = vi.mocked(api.deleteInboxCreator);
const mockCounts = vi.mocked(refreshInboxCounts);

const row = (hasPayments: boolean): CreatorDeleteRow => ({
  platformId: 3,
  externalId: 'c1',
  name: 'A',
  platform: 'Fanbox',
  plans: { planCount: 1 } as CreatorDeleteRow['plans'],
  profile: null,
  payments: hasPayments ? ({ pendingCount: 2 } as CreatorDeleteRow['payments']) : null
});

function setup() {
  const refresh = vi.fn().mockResolvedValue(undefined);
  const onError = vi.fn();
  const view = renderHook(() => useCreatorDeletion({ refresh, onError }));
  return { ...view, refresh, onError };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockDelete.mockResolvedValue({ plans: 1, profiles: 0 });
  mockCounts.mockResolvedValue(undefined);
});

describe('useCreatorDeletion', () => {
  it('要求で対象が立ち、キャンセルで閉じる', () => {
    const { result } = setup();
    expect(result.current.target).toBeNull();
    act(() => result.current.request(row(false)));
    expect(result.current.target).not.toBeNull();
    act(() => result.current.cancel());
    expect(result.current.target).toBeNull();
  });

  it('確定は鍵を送り、一覧と件数を取り直す', async () => {
    const { result, refresh } = setup();
    act(() => result.current.request(row(true)));
    await act(async () => {
      await result.current.confirm();
    });
    expect(mockDelete).toHaveBeenCalledWith({ platformId: 3, externalId: 'c1' });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(mockCounts).toHaveBeenCalledTimes(1);
    expect(result.current.target).toBeNull();
  });

  it('決済が無い人は消えた（gone: true）と返す', async () => {
    const { result } = setup();
    act(() => result.current.request(row(false)));
    let r: { gone: boolean } | null = null;
    await act(async () => {
      r = await result.current.confirm();
    });
    expect(r).toEqual({ gone: true });
  });

  it('決済がある人は残る（gone: false）と返す', async () => {
    const { result } = setup();
    act(() => result.current.request(row(true)));
    let r: { gone: boolean } | null = null;
    await act(async () => {
      r = await result.current.confirm();
    });
    expect(r).toEqual({ gone: false });
  });

  it('失敗はエラーを出して null を返し、取り直さない', async () => {
    mockDelete.mockRejectedValue(new Error('だめ'));
    const { result, refresh, onError } = setup();
    act(() => result.current.request(row(false)));
    let r: { gone: boolean } | null = { gone: true };
    await act(async () => {
      r = await result.current.confirm();
    });
    expect(r).toBeNull();
    expect(onError).toHaveBeenCalledWith('だめ');
    expect(refresh).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });

  it('実行中の二度押しは 1 回しか送らない', async () => {
    let resolve: (v: { plans: number; profiles: number }) => void = () => {};
    mockDelete.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = setup();
    act(() => result.current.request(row(false)));
    await act(async () => {
      const a = result.current.confirm();
      const b = result.current.confirm();
      resolve({ plans: 1, profiles: 0 });
      await Promise.all([a, b]);
    });
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });
});
