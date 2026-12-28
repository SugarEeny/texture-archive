import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createMockCreatorInboxItem as mk } from '../../../test-utils/mockCreatorInboxItem';
import type { PaymentProposalsResponse } from '../../../services/api/inboxPaymentsApi';

vi.mock('../../../services/api', () => ({
  api: {
    getPaymentProposals: vi.fn(),
    getInboxCreatorProfile: vi.fn(),
    // 見出しのマスタ側の画像（未設定として返す）
    getCreatorProfile: vi.fn(async (id: number) => ({ id, iconPath: null, coverPath: null })),
    confirmInboxCreator: vi.fn(),
    confirmPlanCreator: vi.fn(),
    importPaymentProposal: vi.fn(),
    skipPayments: vi.fn(),
    keepPaymentContractOpen: vi.fn(),
    createCreator: vi.fn()
  }
}));
vi.mock('../../../contexts/useMasterData', () => ({
  useMasterData: () => ({
    creatorsWithId: [{ id: 7, name: '鬼針草', distinguishingText: null }],
    refresh: vi.fn().mockResolvedValue(undefined)
  })
}));

import { api } from '../../../services/api';
import { useCreatorDetail } from './useCreatorDetail';

const mockProposals = vi.mocked(api.getPaymentProposals);
const mockProfile = vi.mocked(api.getInboxCreatorProfile);
const mockConfirmPlans = vi.mocked(api.confirmPlanCreator);

const proposals = (): PaymentProposalsResponse => ({
  platform: 'pixivFANBOX',
  payee: { externalId: 'c-1', name: 'おにはり' },
  today: '2026-03-20',
  creator: null,
  match: null,
  creatorCandidates: [],
  payments: [],
  contracts: [],
  proposals: [],
  plans: [],
  collectedPlans: []
});

const remembered = { creator: { id: 7, name: '鬼針草' }, match: 'remembered' as const };

function setup(over: Parameters<typeof mk>[0] = {}) {
  const reload = vi.fn();
  const onConfirmed = vi.fn();
  const item = mk(over);
  const view = renderHook(() => useCreatorDetail({ item, reload, onConfirmed }));
  return { ...view, reload, onConfirmed };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockProposals.mockResolvedValue(proposals());
  mockProfile.mockResolvedValue({ profile: {}, master: null, rows: [] } as never);
});

describe('useCreatorDetail', () => {
  it('最初のタブは initialCreatorTab（プロフィールが未処理ならプロフィール）。タブごとの未処理件数を返す', async () => {
    const { result } = setup();
    expect(result.current.tab).toBe('profile');
    expect(result.current.pending).toEqual({ profile: 1, plans: 2, payments: 1 });
    await waitFor(() => expect(result.current.payments.fetched.isLoading).toBe(false));
    act(() => result.current.setTab('payments'));
    expect(result.current.tab).toBe('payments');
  });

  it('選択は覚えた対応が既定。選び直すと pickedCreatorId 付きで案を取り直す', async () => {
    const { result } = setup(remembered);
    expect(result.current.selectedCreatorId).toBe(7);
    expect(result.current.creatorView).toEqual({
      selected: { id: 7, label: '鬼針草' },
      tag: '覚えた対応'
    });
    await waitFor(() =>
      expect(mockProposals).toHaveBeenCalledWith('pixivFANBOX', 'c-1', undefined)
    );
    act(() => result.current.choose(9));
    expect(result.current.changed).toBe(true);
    await waitFor(() => expect(mockProposals).toHaveBeenLastCalledWith('pixivFANBOX', 'c-1', 9));
  });

  it('決済の案を読み込んでいる間は busy。済むと解ける', async () => {
    const { result } = setup(remembered);
    expect(result.current.busy).toBe(true);
    await waitFor(() => expect(result.current.busy).toBe(false));
  });

  it('決済が届いていない人は案を取らない（busy にもならない）', async () => {
    const { result } = setup({ ...remembered, payments: null });
    expect(mockProposals).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });

  it('プランの確定中は busy', async () => {
    let resolve: (v: never) => void = () => {};
    mockConfirmPlans.mockReturnValue(new Promise((r) => (resolve = r as never)));
    const { result } = setup(remembered);
    await waitFor(() => expect(result.current.busy).toBe(false));
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.plans.confirm();
    });
    expect(result.current.busy).toBe(true);
    await act(async () => {
      resolve({
        outcome: 'created',
        plans: { created: 1, updated: 0, bound: 0, renameSkipped: [], conflicts: [] },
        banners: { written: 0, failed: 0 }
      } as never);
      await done;
    });
    expect(result.current.busy).toBe(false);
  });

  it('選び直すと、プランの確定結果の文を消す', async () => {
    mockConfirmPlans.mockResolvedValue({
      outcome: 'created',
      plans: { created: 2, updated: 0, bound: 0, renameSkipped: [], conflicts: [] },
      banners: { written: 0, failed: 0 }
    });
    const { result } = setup(remembered);
    await act(() => result.current.plans.confirm());
    expect(result.current.plans.message).not.toBeNull();
    act(() => result.current.choose(9));
    expect(result.current.plans.message).toBeNull();
  });

  it('「作る」の導線: 未選択で候補 0 件は名前だけで作る、それ以外は空のダイアログ', async () => {
    vi.mocked(api.createCreator).mockResolvedValue({ id: 42 } as never);
    const { result } = setup();
    await act(async () => result.current.onCreateCreator());
    expect(api.createCreator).toHaveBeenCalledWith({ name: 'おにはり' });
    await waitFor(() => expect(result.current.selectedCreatorId).toBe(42));

    const other = setup(remembered);
    act(() => other.result.current.onCreateCreator());
    expect(other.result.current.payments.create.creatorDialogOpen).toBe(true);
  });
});
