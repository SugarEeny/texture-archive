import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';
import type { PaymentProposalsResponse } from '../../../services/api/inboxPaymentsApi';
import { toPayeeRef } from '../../../utils/creators/creatorInboxAdapters';
import { createMockCreatorInboxItem as mk } from '../../../test-utils/mockCreatorInboxItem';
import { proposalKey } from '../../../utils/payments/proposalView';

vi.mock('../../../services/api', () => ({
  api: {
    getPaymentProposals: vi.fn(),
    importPaymentProposal: vi.fn(),
    skipPayments: vi.fn(),
    keepPaymentContractOpen: vi.fn(),
    createCreator: vi.fn()
  }
}));
vi.mock('../../../contexts/useMasterData', () => ({
  useMasterData: () => ({ refresh: vi.fn().mockResolvedValue(undefined) })
}));

import { api } from '../../../services/api';
import { usePaymentsTab } from './usePaymentsTab';

const mockGet = vi.mocked(api.getPaymentProposals);
const mockImport = vi.mocked(api.importPaymentProposal);
const mockCreateCreator = vi.mocked(api.createCreator);

const base = { startedAt: '2026-01-15', amount: 500, currency: 'JPY' };
const NEW1: PaymentProposal = {
  kind: 'new',
  cycle: 'monthly',
  ...base,
  endedAt: null,
  paymentIds: [1]
};
const EXTEND: PaymentProposal = {
  kind: 'extend',
  cycle: 'monthly',
  contractId: 7,
  ...base,
  endedAt: null,
  endUpdate: null,
  paymentIds: [3]
};
const REVIEW: PaymentProposal = { kind: 'review', ...base, paymentIds: [2], contractIds: [4] };

const response = (proposals: PaymentProposal[]): PaymentProposalsResponse => ({
  platform: 'pixivFANBOX',
  payee: { externalId: 'c-1', name: 'おにはり' },
  today: '2026-03-20',
  creator: null,
  match: null,
  creatorCandidates: [],
  payments: [],
  contracts: [],
  proposals,
  plans: [],
  collectedPlans: []
});

const payee = toPayeeRef(mk());

function setup(over: { creatorId?: number | null; picked?: number } = {}) {
  const reloadList = vi.fn();
  const onConfirmed = vi.fn();
  const choose = vi.fn();
  const view = renderHook(() =>
    usePaymentsTab({
      payee,
      creatorId: over.creatorId === undefined ? 9 : over.creatorId,
      pickedCreatorId: over.picked,
      choose,
      reloadList,
      onConfirmed
    })
  );
  return { ...view, reloadList, onConfirmed, choose };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockResolvedValue(response([NEW1, EXTEND, REVIEW]));
  mockImport.mockResolvedValue({ contractId: 1, linked: 1 });
});

describe('usePaymentsTab', () => {
  it('案は platform 名と externalId で取り、人が選び直した creatorId だけを伝える', async () => {
    const { result } = setup({ picked: 3 });
    await waitFor(() => expect(result.current.proposals).toHaveLength(3));
    expect(mockGet).toHaveBeenCalledWith('pixivFANBOX', 'c-1', 3);
  });

  it('選び直していなければ creatorId は伝えない', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.proposals).toHaveLength(3));
    expect(mockGet).toHaveBeenCalledWith('pixivFANBOX', 'c-1', undefined);
  });

  it('すべて確定の対象は review を除く。選択の有無を hasCreator に出す', async () => {
    const { result } = setup({ creatorId: null });
    await waitFor(() => expect(result.current.proposals).toHaveLength(3));
    expect(result.current.openCount).toBe(2);
    expect(result.current.hasCreator).toBe(false);
    expect(result.current.busy).toBe(false);
    expect(result.current.planOptionsFor(NEW1)).toBeDefined();
  });

  it('確定は選択中のクリエイターを送り、成功で一覧と案を取り直して onConfirmed を呼ぶ', async () => {
    const { result, reloadList, onConfirmed } = setup();
    await waitFor(() => expect(result.current.proposals).toHaveLength(3));
    await act(async () => result.current.confirm.confirm(EXTEND));
    expect(mockImport).toHaveBeenCalledWith(
      expect.objectContaining({ creatorId: 9, kind: 'extend', contractId: 7 })
    );
    expect(result.current.busy).toBe(false);
    expect(reloadList).toHaveBeenCalled();
    expect(onConfirmed).toHaveBeenCalled();
    expect(result.current.confirm.isConfirmed(proposalKey(EXTEND))).toBe(true);
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
  });

  it('クリエイターをその場で作ると選んで一覧を取り直す', async () => {
    mockCreateCreator.mockResolvedValue({ id: 42 } as never);
    const { result, choose, reloadList } = setup({ creatorId: null });
    await waitFor(() => expect(result.current.proposals).toHaveLength(3));
    await act(async () => {
      await result.current.create.createCreatorByName('おにはり');
    });
    expect(choose).toHaveBeenCalledWith(42);
    expect(reloadList).toHaveBeenCalled();
  });
});
