import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { PlanConfirmResponse, PlanCreatorItem } from '../../../services/api/inboxPlansApi';

vi.mock('../../../services/api', () => ({
  api: { confirmPlanCreator: vi.fn() }
}));

import { api } from '../../../services/api';
import { usePlanCreatorConfirm } from './usePlanCreatorConfirm';

const mockConfirm = vi.mocked(api.confirmPlanCreator);

const item = (over: Partial<PlanCreatorItem> = {}): PlanCreatorItem => ({
  platformId: 1,
  platform: 'pixivFANBOX',
  creatorExternalId: 'c-1',
  creatorName: 'おにはり',
  lastReceivedAt: '2026-10-09T12:00:00.000Z',
  planCount: 2,
  unregisteredCount: 2,
  goneUnboundCount: 0,
  creator: null,
  match: null,
  creatorCandidates: [],
  plans: [],
  ...over
});

const ok = (over: Partial<PlanConfirmResponse['plans']> = {}): PlanConfirmResponse => ({
  outcome: 'created',
  plans: { created: 2, updated: 0, bound: 0, renameSkipped: [], conflicts: [], ...over },
  banners: { written: 0, failed: 0 }
});

beforeEach(() => vi.clearAllMocks());

const useSubject = (
  props: {
    item?: PlanCreatorItem;
    creatorId?: number | null;
    reload?: () => void;
    onConfirmed?: () => void;
  } = {}
) =>
  usePlanCreatorConfirm({
    item: props.item ?? item(),
    creatorId: props.creatorId === undefined ? null : props.creatorId,
    reload: props.reload ?? vi.fn(),
    onConfirmed: props.onConfirmed
  });

describe('usePlanCreatorConfirm', () => {
  it('選択が無ければ確定しない', async () => {
    const { result } = renderHook(() => useSubject());
    await act(() => result.current.confirm());
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it('渡された選択で確定し、成功で一覧の取り直しと onConfirmed、結果の文', async () => {
    mockConfirm.mockResolvedValue(ok());
    const reload = vi.fn();
    const onConfirmed = vi.fn();
    const { result } = renderHook(() => useSubject({ creatorId: 9, reload, onConfirmed }));
    await act(() => result.current.confirm());
    expect(mockConfirm).toHaveBeenCalledWith({
      platformId: 1,
      creatorExternalId: 'c-1',
      creatorId: 9
    });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(result.current.message).toContain('2 件をマスタに反映しました');
    expect(result.current.error).toBeNull();
  });

  it('失敗は error に出し、取り直しも onConfirmed もしない', async () => {
    mockConfirm.mockRejectedValue(new Error('届いたプランがありません'));
    const reload = vi.fn();
    const onConfirmed = vi.fn();
    const { result } = renderHook(() => useSubject({ creatorId: 9, reload, onConfirmed }));
    await act(() => result.current.confirm());
    expect(result.current.error).toBe('届いたプランがありません');
    expect(result.current.message).toBeNull();
    expect(reload).not.toHaveBeenCalled();
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it('実行中の二重押しは 1 回だけ送る', async () => {
    let resolve: (v: PlanConfirmResponse) => void = () => {};
    mockConfirm.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => useSubject({ creatorId: 9 }));
    let p1: Promise<void> = Promise.resolve();
    act(() => {
      p1 = result.current.confirm();
      void result.current.confirm();
    });
    expect(result.current.isConfirming).toBe(true);
    await act(async () => {
      resolve(ok());
      await p1;
    });
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(result.current.isConfirming).toBe(false);
  });

  it('結果は別のクリエイターを見たら持ち越さず、resetOutcome で消せる', async () => {
    mockConfirm.mockResolvedValue(ok());
    const { result, rerender } = renderHook(
      ({ it }: { it: PlanCreatorItem }) => useSubject({ item: it, creatorId: 9 }),
      { initialProps: { it: item() } }
    );
    await act(() => result.current.confirm());
    expect(result.current.message).not.toBeNull();
    act(() => result.current.resetOutcome());
    expect(result.current.message).toBeNull();
    await act(() => result.current.confirm());
    rerender({ it: item({ creatorExternalId: 'c-2' }) });
    expect(result.current.message).toBeNull();
  });
});
