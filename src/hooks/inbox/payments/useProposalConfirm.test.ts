import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';
import type { PaymentDto } from '../../../services/api/inboxPaymentsApi';
import { ApiError } from '../../../services/apiFetch';
import { proposalKey, type ProposalDraft } from '../../../utils/payments/proposalView';

vi.mock('../../../services/api', () => ({
  api: {
    importPaymentProposal: vi.fn(),
    skipPayments: vi.fn(),
    keepPaymentContractOpen: vi.fn()
  }
}));

import { api } from '../../../services/api';
import { STALE_BANNER, useProposalConfirm } from './useProposalConfirm';

const mockImport = vi.mocked(api.importPaymentProposal);
const mockSkip = vi.mocked(api.skipPayments);
const mockKeepOpen = vi.mocked(api.keepPaymentContractOpen);

const pay = (id: number, over: Partial<PaymentDto> = {}): PaymentDto => ({
  id,
  platformId: 1,
  platform: 'サイト',
  paymentId: `p${id}`,
  paidAt: '2026-01-15T00:00:00.000Z',
  paidDay: '2026-01-15',
  amount: 500,
  currency: 'JPY',
  payee: { externalId: 'payee-1', name: '支払先' },
  extra: null,
  receivedAt: '2026-01-01T00:00:00.000Z',
  contractId: null,
  skipped: false,
  ...over
});

const base = { startedAt: '2026-01-15', amount: 500, currency: 'JPY' };
const NEW1: PaymentProposal = {
  kind: 'new',
  cycle: 'monthly',
  ...base,
  endedAt: null,
  paymentIds: [1, 2]
};
const NEW2: PaymentProposal = {
  kind: 'new',
  cycle: 'once',
  ...base,
  startedAt: '2026-05-01',
  paymentIds: [3]
};
const EXTEND: PaymentProposal = {
  kind: 'extend',
  cycle: 'monthly',
  contractId: 7,
  ...base,
  endedAt: null,
  endUpdate: null,
  paymentIds: [10, 11]
};
const END: PaymentProposal = {
  kind: 'end',
  cycle: 'monthly',
  contractId: 8,
  ...base,
  endedAt: '2026-06-15',
  paymentIds: [20]
};
const REVIEW: PaymentProposal = { kind: 'review', ...base, paymentIds: [30], contractIds: [1, 2] };

const payments = [
  pay(1),
  pay(2),
  pay(3),
  pay(10, { contractId: 7 }),
  pay(11),
  pay(20, { contractId: 8 }),
  pay(30)
];

const reloadProposals = vi.fn();
const reloadPayees = vi.fn();

function setup(
  over: {
    proposals?: PaymentProposal[];
    creatorId?: number | null;
    planId?: number | null;
    source?: 'master' | 'site';
  } = {}
) {
  const planId = over.planId === undefined ? 3 : over.planId;
  const draftFor = (p: PaymentProposal): ProposalDraft => ({
    plan:
      p.kind === 'new' && planId !== null ? { source: over.source ?? 'master', id: planId } : null
  });
  return renderHook(
    (props: { proposals: PaymentProposal[] }) =>
      useProposalConfirm({
        platform: 'サイト',
        payee: 'payee-1',
        creatorId: over.creatorId === undefined ? 9 : over.creatorId,
        proposals: props.proposals,
        payments,
        draftFor,
        reloadProposals,
        reloadPayees
      }),
    { initialProps: { proposals: over.proposals ?? [NEW1, NEW2, EXTEND, END, REVIEW] } }
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockImport.mockResolvedValue({ contractId: 1, linked: 1 });
  mockSkip.mockResolvedValue({ updated: 1 });
  mockKeepOpen.mockResolvedValue({ contractId: 8 });
});

describe('confirm（1 件）', () => {
  it('new は対象プラン・決済・クリエイターを送り、成功で proposals と payees を取り直す（楽観更新しない）', async () => {
    const { result } = setup();
    await act(async () => result.current.confirm(NEW1));
    expect(mockImport).toHaveBeenCalledWith({
      platform: 'サイト',
      payee: { externalId: 'payee-1' },
      kind: 'new',
      paymentIds: [1, 2],
      target: { planId: 3 },
      creatorId: 9
    });
    expect(reloadProposals).toHaveBeenCalledTimes(1);
    expect(reloadPayees).toHaveBeenCalledTimes(1);
  });

  it('人が直した期間・額（下書き）だけを new の要求へ載せる。継続中（null）も載る', async () => {
    const draftFor = (): ProposalDraft => ({
      plan: { source: 'master', id: 4 },
      endedAt: null,
      amount: 700,
      startedAt: '2026-02-01'
    });
    const { result } = renderHook(() =>
      useProposalConfirm({
        platform: 'サイト',
        payee: 'payee-1',
        creatorId: 9,
        proposals: [NEW1],
        payments,
        draftFor,
        reloadProposals,
        reloadPayees
      })
    );
    await act(async () => result.current.confirm(NEW1));
    expect(mockImport).toHaveBeenCalledWith(
      expect.objectContaining({
        target: { planId: 4 },
        startedAt: '2026-02-01',
        endedAt: null,
        amount: 700
      })
    );
  });

  it('extend は契約 id と新しい決済だけ、end は契約 id と決済（期間・額・対象は送らない）', async () => {
    const { result } = setup();
    await act(async () => result.current.confirm(EXTEND));
    expect(mockImport).toHaveBeenLastCalledWith({
      platform: 'サイト',
      payee: { externalId: 'payee-1' },
      kind: 'extend',
      paymentIds: [10, 11],
      contractId: 7,
      creatorId: 9
    });
    await act(async () => result.current.confirm(END));
    expect(mockImport).toHaveBeenLastCalledWith({
      platform: 'サイト',
      payee: { externalId: 'payee-1' },
      kind: 'end',
      paymentIds: [20],
      contractId: 8,
      creatorId: 9
    });
  });

  it('サイトのプランを選んだ new は target に collectedPlanId を送る', async () => {
    const { result } = setup({ source: 'site', planId: 21 });
    await act(async () => result.current.confirm(NEW1));
    expect(mockImport).toHaveBeenCalledWith(
      expect.objectContaining({ target: { collectedPlanId: 21 }, creatorId: 9 })
    );
  });

  describe('クリエイターが決まっていないとき（creatorId = null）', () => {
    it('サイトのプランを選んでいても確定しない（collectedPlanId は creatorId が要る）', async () => {
      const { result } = setup({ creatorId: null, source: 'site', planId: 21 });
      await act(async () => result.current.confirm(NEW1));
      expect(mockImport).not.toHaveBeenCalled();
      expect(result.current.canConfirmAll).toBe(false);
    });

    it('new は確定しない（プランが入っていても API を呼ばない）', async () => {
      const { result } = setup({ creatorId: null });
      await act(async () => result.current.confirm(NEW1));
      expect(mockImport).not.toHaveBeenCalled();
    });

    it('extend / end は確定でき、要求に creatorId は載らない', async () => {
      const { result } = setup({ creatorId: null });
      await act(async () => result.current.confirm(EXTEND));
      await act(async () => result.current.confirm(END));
      expect(mockImport).toHaveBeenCalledTimes(2);
      for (const call of mockImport.mock.calls) expect(call[0]).not.toHaveProperty('creatorId');
    });

    it('すべて確定は、new があれば不可・無ければ可', () => {
      expect(setup({ creatorId: null }).result.current.canConfirmAll).toBe(false);
      expect(
        setup({ creatorId: null, proposals: [EXTEND, END] }).result.current.canConfirmAll
      ).toBe(true);
    });
  });

  it('review は確定できない（API を呼ばない）', async () => {
    const { result } = setup();
    await act(async () => result.current.confirm(REVIEW));
    expect(mockImport).not.toHaveBeenCalled();
  });

  it('プランが未選択の new は確定しない', async () => {
    const { result } = setup({ planId: null });
    await act(async () => result.current.confirm(NEW1));
    expect(mockImport).not.toHaveBeenCalled();
  });

  it('成功したカードは取り直しの間 confirmed（操作不可）になる', async () => {
    const { result } = setup();
    expect(result.current.isLocked(proposalKey(NEW1))).toBe(false);
    await act(async () => result.current.confirm(NEW1));
    expect(result.current.isConfirmed(proposalKey(NEW1))).toBe(true);
    expect(result.current.isLocked(proposalKey(NEW1))).toBe(true);
    expect(result.current.isLocked(proposalKey(NEW2))).toBe(false);
  });

  it('実行中はそのカードが操作不可で、終われば解ける（失敗時）', async () => {
    let reject: (e: unknown) => void = () => {};
    mockImport.mockImplementationOnce(() => new Promise((_r, rj) => (reject = rj)));
    const { result } = setup();
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.confirm(NEW1);
    });
    expect(result.current.isLocked(proposalKey(NEW1))).toBe(true);
    await act(async () => {
      reject(new ApiError(400, '入力が不正です'));
      await done;
    });
    expect(result.current.isLocked(proposalKey(NEW1))).toBe(false);
  });
});

describe('409 / 400 / 404 の読み分け', () => {
  it('重なり（409 + conflictId）はカード内のエラーで、取り直さず下書きに触らない', async () => {
    mockImport.mockRejectedValueOnce(new ApiError(409, '期間が重なります', { conflictId: 5 }));
    const { result } = setup();
    await act(async () => result.current.confirm(NEW1));
    expect(result.current.cardErrors[proposalKey(NEW1)]).toBe('期間が重なります');
    expect(result.current.banner).toBeNull();
    expect(reloadProposals).not.toHaveBeenCalled();
    expect(result.current.isConfirmed(proposalKey(NEW1))).toBe(false);
  });

  it('案が古い（409 のそれ以外）は上の帯で知らせて取り直す', async () => {
    mockImport.mockRejectedValueOnce(new ApiError(409, '案が古い'));
    const { result } = setup();
    await act(async () => result.current.confirm(NEW1));
    expect(result.current.banner).toBe(STALE_BANNER);
    // 左の一覧（タグ・件数）も古くなっているので、支払先の一覧も取り直す
    expect(reloadPayees).toHaveBeenCalledTimes(1);
    expect(STALE_BANNER).toBe('案が更新されていたので取り直しました。確かめてから確定してください');
    expect(reloadProposals).toHaveBeenCalledTimes(1);
    expect(result.current.cardErrors[proposalKey(NEW1)]).toBeUndefined();
  });

  it('400 はカード内のエラー', async () => {
    mockImport.mockRejectedValueOnce(new ApiError(400, '金額が不正です'));
    const { result } = setup();
    await act(async () => result.current.confirm(NEW1));
    expect(result.current.cardErrors[proposalKey(NEW1)]).toBe('金額が不正です');
    expect(reloadProposals).not.toHaveBeenCalled();
  });

  it('404 は proposals と payees の両方を取り直す', async () => {
    mockImport.mockRejectedValueOnce(new ApiError(404, '決済が見つかりません'));
    const { result } = setup();
    await act(async () => result.current.confirm(NEW1));
    expect(reloadProposals).toHaveBeenCalledTimes(1);
    expect(reloadPayees).toHaveBeenCalledTimes(1);
  });

  it('その他のエラーもカード内。次の確定の成功で消える', async () => {
    mockImport.mockRejectedValueOnce(new Error('network'));
    const { result } = setup();
    await act(async () => result.current.confirm(NEW1));
    expect(result.current.cardErrors[proposalKey(NEW1)]).toBe('決済の取り込みに失敗しました');
    await act(async () => result.current.confirm(NEW1));
    expect(result.current.cardErrors[proposalKey(NEW1)]).toBeUndefined();
  });

  it('帯は dismissBanner() で閉じる', async () => {
    mockImport.mockRejectedValueOnce(new ApiError(409, '古い'));
    const { result } = setup();
    await act(async () => result.current.confirm(NEW1));
    act(() => result.current.dismissBanner());
    expect(result.current.banner).toBeNull();
  });
});

describe('clearCardError', () => {
  it('そのカードのエラーだけを消す', async () => {
    mockImport.mockRejectedValueOnce(new ApiError(409, '期間が重なります', { conflictId: 5 }));
    mockImport.mockRejectedValueOnce(new ApiError(400, '金額が不正です'));
    const { result } = setup();
    await act(async () => result.current.confirm(NEW1));
    await act(async () => result.current.confirm(NEW2));
    expect(Object.keys(result.current.cardErrors)).toHaveLength(2);
    act(() => result.current.clearCardError(proposalKey(NEW1)));
    expect(result.current.cardErrors[proposalKey(NEW1)]).toBeUndefined();
    expect(result.current.cardErrors[proposalKey(NEW2)]).toBe('金額が不正です');
  });
});

describe('confirmAll', () => {
  it('canConfirmAll: new / extend / end があり、new のプランがそろっているときだけ可（review は数えない）', () => {
    expect(setup().result.current.canConfirmAll).toBe(true);
    expect(setup({ planId: null }).result.current.canConfirmAll).toBe(false);
    expect(setup({ proposals: [REVIEW] }).result.current.canConfirmAll).toBe(false);
    // プラン未選択でも new が無ければ可
    expect(setup({ planId: null, proposals: [EXTEND, END] }).result.current.canConfirmAll).toBe(
      true
    );
  });

  it('押した時点の new / extend / end を表示順に 1 件ずつ import し、最後に 1 回だけ取り直す（review は除外）', async () => {
    const order: string[] = [];
    mockImport.mockImplementation(async (req) => {
      order.push(req.kind);
      return { contractId: 1, linked: 1 };
    });
    const { result } = setup();
    await act(async () => result.current.confirmAll());
    expect(order).toEqual(['new', 'new', 'extend', 'end']);
    expect(reloadProposals).toHaveBeenCalledTimes(1);
    expect(reloadPayees).toHaveBeenCalledTimes(1);
    expect(result.current.isConfirmed(proposalKey(REVIEW))).toBe(false);
    expect(result.current.isConfirmed(proposalKey(NEW1))).toBe(true);
  });

  it('1 件ずつ順に（前の応答を待ってから次へ）', async () => {
    let resolveFirst: (v: { contractId: number; linked: number }) => void = () => {};
    mockImport.mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)));
    const { result } = setup({ proposals: [NEW1, NEW2] });
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.confirmAll();
    });
    expect(mockImport).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveFirst({ contractId: 1, linked: 2 });
      await done;
    });
    expect(mockImport).toHaveBeenCalledTimes(2);
  });

  it('進捗は k / n。実行中は全カードが操作不可で、終われば進捗は消える', async () => {
    type Res = { contractId: number; linked: number };
    let resolveFirst: (v: Res) => void = () => {};
    let resolveSecond: (v: Res) => void = () => {};
    mockImport.mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)));
    mockImport.mockImplementationOnce(() => new Promise((r) => (resolveSecond = r)));
    const { result } = setup({ proposals: [NEW1, NEW2] });
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.confirmAll();
    });
    expect(result.current.progress).toEqual({ done: 0, total: 2 });
    expect(result.current.isRunningAll).toBe(true);
    expect(result.current.isLocked(proposalKey(NEW2))).toBe(true);
    await act(async () => {
      resolveFirst({ contractId: 1, linked: 2 });
      await Promise.resolve();
    });
    expect(result.current.progress).toEqual({ done: 1, total: 2 });
    await act(async () => {
      resolveSecond({ contractId: 2, linked: 1 });
      await done;
    });
    expect(result.current.progress).toBeNull();
    expect(result.current.isRunningAll).toBe(false);
  });

  it('途中でエラーが出たらそこで止め、そのカードにエラーを出し、最後に 1 回だけ取り直す', async () => {
    mockImport
      .mockResolvedValueOnce({ contractId: 1, linked: 2 })
      .mockRejectedValueOnce(new ApiError(409, '期間が重なります', { conflictId: 2 }));
    const { result } = setup();
    await act(async () => result.current.confirmAll());
    expect(mockImport).toHaveBeenCalledTimes(2);
    expect(result.current.cardErrors[proposalKey(NEW2)]).toBe('期間が重なります');
    expect(result.current.isConfirmed(proposalKey(NEW1))).toBe(true);
    expect(result.current.isConfirmed(proposalKey(NEW2))).toBe(false);
    expect(reloadProposals).toHaveBeenCalledTimes(1);
    expect(reloadPayees).toHaveBeenCalledTimes(1);
  });

  it('途中で案が古い（409）と分かったら帯を出して止める', async () => {
    mockImport.mockRejectedValueOnce(new ApiError(409, '古い'));
    const { result } = setup();
    await act(async () => result.current.confirmAll());
    expect(mockImport).toHaveBeenCalledTimes(1);
    expect(result.current.banner).toBe(STALE_BANNER);
  });

  it('プラン未選択のカードがあれば何もしない', async () => {
    const { result } = setup({ planId: null });
    await act(async () => result.current.confirmAll());
    expect(mockImport).not.toHaveBeenCalled();
  });

  it('実行中の 2 重起動は無視する', async () => {
    let resolve: (v: { contractId: number; linked: number }) => void = () => {};
    mockImport.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const { result } = setup({ proposals: [NEW1] });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.confirmAll();
    });
    await act(async () => result.current.confirmAll());
    expect(mockImport).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve({ contractId: 1, linked: 2 });
      await first;
    });
  });
});

describe('取り込まない / 取り込みに戻す / 継続のまま', () => {
  it('skip は案の決済のうち未取り込み（契約に結ばれていない）の id だけを昇順で送り、取り直す', async () => {
    const { result } = setup();
    await act(async () =>
      result.current.skip({ ...EXTEND, paymentIds: [11, 10] } as PaymentProposal)
    );
    expect(mockSkip).toHaveBeenCalledWith({ paymentIds: [11], skipped: true });
    expect(reloadProposals).toHaveBeenCalledTimes(1);
    expect(reloadPayees).toHaveBeenCalledTimes(1);
  });

  it('未取り込みの決済が無い案（end）の skip は何も送らない', async () => {
    const { result } = setup();
    await act(async () => result.current.skip(END));
    expect(mockSkip).not.toHaveBeenCalled();
  });

  it('取り込みに戻す（restore）は指定した決済に skipped=false を送る', async () => {
    const { result } = setup();
    await act(async () => result.current.restore([5, 4]));
    expect(mockSkip).toHaveBeenCalledWith({ paymentIds: [4, 5], skipped: false });
    expect(reloadProposals).toHaveBeenCalledTimes(1);
  });

  it('skip の失敗はカード内のエラーで、取り直さない', async () => {
    mockSkip.mockRejectedValueOnce(new ApiError(404, '決済が見つかりません'));
    const { result } = setup();
    await act(async () => result.current.skip(NEW1));
    expect(result.current.cardErrors[proposalKey(NEW1)]).toBe('決済が見つかりません');
  });

  it('継続のまま（keep-open）は end の契約と終わりを送り、取り直す', async () => {
    const { result } = setup();
    await act(async () => result.current.keepOpen(END));
    expect(mockKeepOpen).toHaveBeenCalledWith({
      platform: 'サイト',
      payee: { externalId: 'payee-1' },
      contractId: 8,
      endedAt: '2026-06-15'
    });
    expect(reloadProposals).toHaveBeenCalledTimes(1);
    expect(reloadPayees).toHaveBeenCalledTimes(1);
  });

  it('keep-open で案が古い（409）なら帯を出して取り直す。end 以外では何もしない', async () => {
    mockKeepOpen.mockRejectedValueOnce(new ApiError(409, '古い'));
    const { result } = setup();
    await act(async () => result.current.keepOpen(END));
    expect(result.current.banner).toBe(STALE_BANNER);
    expect(reloadProposals).toHaveBeenCalledTimes(1);
    mockKeepOpen.mockClear();
    await act(async () => result.current.keepOpen(NEW1));
    expect(mockKeepOpen).not.toHaveBeenCalled();
  });
});
