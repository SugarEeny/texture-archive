import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';
import type {
  CollectedPlanDto,
  PlanCandidateDto
} from '../../../../server/helpers/inbox/payments/paymentDtoTypes';
import { proposalKey } from '../../../utils/payments/proposalView';
import { useProposalDrafts } from './useProposalDrafts';

const plan = (
  id: number,
  amounts: [number, string][] = [],
  archived = false
): PlanCandidateDto => ({
  id,
  name: `プラン${id}`,
  tier: id,
  authorId: 1,
  archived,
  contractAmounts: amounts.map(([amount, currency]) => ({ amount, currency })),
  fee: null,
  currency: null,
  supporting: false
});

const newProposal = (paymentIds: number[], amount = 500): PaymentProposal => ({
  kind: 'new',
  cycle: 'monthly',
  startedAt: '2026-01-15',
  endedAt: null,
  amount,
  currency: 'JPY',
  paymentIds
});

const A = newProposal([1, 2]);
const B = newProposal([3], 1500);

describe('useProposalDrafts', () => {
  it('下書きが無いカードは既定値から導く（一致が 1 つのプランが既定、期間・額は案の値のまま = 未指定）', () => {
    const { result } = renderHook(() =>
      useProposalDrafts([plan(1, [[500, 'JPY']]), plan(2)], true)
    );
    expect(result.current.draftFor(A)).toEqual({ plan: { source: 'master', id: 1 } });
  });

  it('一致が無い・複数ならプランは null（人が選ぶ）', () => {
    const { result } = renderHook(() => useProposalDrafts([plan(1), plan(2)], true));
    expect(result.current.draftFor(A).plan).toBeNull();
  });

  it('カードごとの額で既定を決める（同じプラン一覧でもカードで違う）', () => {
    const { result } = renderHook(() =>
      useProposalDrafts([plan(1, [[500, 'JPY']]), plan(2, [[1500, 'JPY']])], true)
    );
    expect(result.current.draftFor(A).plan).toEqual({ source: 'master', id: 1 });
    expect(result.current.draftFor(B).plan).toEqual({ source: 'master', id: 2 });
  });

  it('change(key, partial) で上書きし、変えた項目だけが変わる', () => {
    const { result } = renderHook(() =>
      useProposalDrafts([plan(1, [[500, 'JPY']]), plan(2)], true)
    );
    act(() => result.current.change(proposalKey(A), { plan: { source: 'master', id: 2 } }));
    expect(result.current.draftFor(A)).toEqual({ plan: { source: 'master', id: 2 } });
    act(() => result.current.change(proposalKey(A), { endedAt: '2026-09-01', amount: 600 }));
    expect(result.current.draftFor(A)).toEqual({
      plan: { source: 'master', id: 2 },
      endedAt: '2026-09-01',
      amount: 600
    });
  });

  it('プランを null に戻す（選び直し）も上書きとして効く。既定には戻らない', () => {
    const { result } = renderHook(() => useProposalDrafts([plan(1, [[500, 'JPY']])], true));
    act(() => result.current.change(proposalKey(A), { plan: null }));
    expect(result.current.draftFor(A).plan).toBeNull();
  });

  it('継続中（endedAt = null）への上書きは「未指定」と区別される', () => {
    const ended = { ...A, endedAt: '2026-09-01' } as PaymentProposal;
    const { result } = renderHook(() => useProposalDrafts([plan(1)], true));
    expect(result.current.draftFor(ended).endedAt).toBeUndefined();
    act(() => result.current.change(proposalKey(ended), { endedAt: null }));
    expect(result.current.draftFor(ended).endedAt).toBeNull();
  });

  it('カードごとに独立している', () => {
    const { result } = renderHook(() => useProposalDrafts([plan(1), plan(2)], true));
    act(() => result.current.change(proposalKey(A), { plan: { source: 'master', id: 2 } }));
    expect(result.current.draftFor(B).plan).toBeNull();
  });

  it('取り直した（プラン候補が差し替わった）後も、同じキーのカードは入力が残る', () => {
    const { result, rerender } = renderHook(
      ({ plans }: { plans: PlanCandidateDto[] }) => useProposalDrafts(plans, true),
      { initialProps: { plans: [plan(1), plan(2)] } }
    );
    act(() =>
      result.current.change(proposalKey(A), {
        plan: { source: 'master', id: 2 },
        startedAt: '2026-02-01'
      })
    );
    rerender({ plans: [plan(1, [[500, 'JPY']]), plan(2), plan(3)] });
    expect(result.current.draftFor(A)).toEqual({
      plan: { source: 'master', id: 2 },
      startedAt: '2026-02-01'
    });
    // 同じ集合の決済を別の並びで持つ案も同じキー
    expect(result.current.draftFor({ ...A, paymentIds: [2, 1] } as PaymentProposal).plan).toEqual({
      source: 'master',
      id: 2
    });
  });

  it('下書きの無いカードの既定は、プラン候補が差し替わると導き直される', () => {
    const { result, rerender } = renderHook(
      ({ plans }: { plans: PlanCandidateDto[] }) => useProposalDrafts(plans, true),
      { initialProps: { plans: [plan(1), plan(2)] } }
    );
    expect(result.current.draftFor(A).plan).toBeNull();
    rerender({ plans: [plan(1, [[500, 'JPY']]), plan(2)] });
    expect(result.current.draftFor(A).plan).toEqual({ source: 'master', id: 1 });
  });

  it('change と draftFor の参照は再レンダーで安定している（change）', () => {
    const { result, rerender } = renderHook(() => useProposalDrafts([plan(1)], true));
    const first = result.current.change;
    rerender();
    expect(result.current.change).toBe(first);
  });

  describe('クリエイターが決まっていないとき（hasCreator = false）', () => {
    it('一致するプランがあっても既定を入れない（別人のプランを裏で選ばない）', () => {
      const { result } = renderHook(() => useProposalDrafts([plan(1, [[500, 'JPY']])], false));
      expect(result.current.draftFor(A).plan).toBeNull();
    });

    it('クリエイターが決まると既定が入る', () => {
      const { result, rerender } = renderHook(
        ({ has }: { has: boolean }) => useProposalDrafts([plan(1, [[500, 'JPY']])], has),
        { initialProps: { has: false } }
      );
      expect(result.current.draftFor(A).plan).toBeNull();
      rerender({ has: true });
      expect(result.current.draftFor(A).plan).toEqual({ source: 'master', id: 1 });
    });

    it('人が選んでいたプランも、クリエイターが外れている間は使わない', () => {
      const { result, rerender } = renderHook(
        ({ has }: { has: boolean }) => useProposalDrafts([plan(1), plan(2)], has),
        { initialProps: { has: true } }
      );
      act(() => result.current.change(proposalKey(A), { plan: { source: 'master', id: 2 } }));
      rerender({ has: false });
      expect(result.current.draftFor(A).plan).toBeNull();
      rerender({ has: true });
      expect(result.current.draftFor(A).plan).toEqual({ source: 'master', id: 2 });
    });
  });

  it('選んでいたプランが今の候補に無ければ（クリエイターを選び直した）既定へ戻る。null の選び直しは残る', () => {
    const { result, rerender } = renderHook(
      ({ plans }: { plans: PlanCandidateDto[] }) => useProposalDrafts(plans, true),
      { initialProps: { plans: [plan(1), plan(2)] } }
    );
    act(() => result.current.change(proposalKey(A), { plan: { source: 'master', id: 2 } }));
    rerender({ plans: [plan(7, [[500, 'JPY']])] });
    expect(result.current.draftFor(A).plan).toEqual({ source: 'master', id: 7 });
    act(() => result.current.change(proposalKey(B), { plan: null }));
    rerender({ plans: [plan(8, [[1500, 'JPY']])] });
    expect(result.current.draftFor(B).plan).toBeNull();
  });
});

describe('useProposalDrafts: サイトのプラン', () => {
  const site = (id: number, name: string, fee = 500, planId: number | null = null) =>
    ({
      id,
      name,
      fee,
      currency: 'JPY',
      description: null,
      adult: null,
      supporting: false,
      gone: false,
      planId,
      imageUrl: null
    }) satisfies CollectedPlanDto;
  type Args = { plans: PlanCandidateDto[]; sites: CollectedPlanDto[]; has: boolean };
  const setup = (init: Args) =>
    renderHook((a: Args) => useProposalDrafts(a.plans, a.has, a.sites), { initialProps: init });

  it('クリエイター未確定でもサイトの既定は入る（マスタは入らない）', () => {
    const { result } = setup({
      plans: [plan(1, [[500, 'JPY']])],
      sites: [site(10, 'A')],
      has: false
    });
    expect(result.current.draftFor(A).plan).toEqual({ source: 'site', id: 10 });
  });

  it('人が選んだサイトのプランは、今の選択肢にあれば残る', () => {
    const { result } = setup({ plans: [], sites: [site(10, 'A'), site(11, 'B', 300)], has: true });
    act(() => result.current.change(proposalKey(A), { plan: { source: 'site', id: 11 } }));
    expect(result.current.draftFor(A).plan).toEqual({ source: 'site', id: 11 });
  });

  it('選んだサイトのプランが選択肢から消えたら、結ばれたマスタのプランへ選択を移す', () => {
    const { result, rerender } = setup({
      plans: [],
      sites: [site(10, 'A'), site(11, 'B', 300)],
      has: true
    });
    act(() => result.current.change(proposalKey(A), { plan: { source: 'site', id: 11 } }));
    // 確定 → 取り直し: マスタに登録され、行が結ばれた
    rerender({ plans: [plan(7)], sites: [site(10, 'A'), site(11, 'B', 300, 7)], has: true });
    expect(result.current.draftFor(A).plan).toEqual({ source: 'master', id: 7 });
  });

  it('クリエイターを後から選んで同名のマスタが現れたら、そのプランへ移す', () => {
    const { result, rerender } = setup({ plans: [], sites: [site(10, 'A')], has: false });
    act(() => result.current.change(proposalKey(A), { plan: { source: 'site', id: 10 } }));
    expect(result.current.draftFor(A).plan).toEqual({ source: 'site', id: 10 });
    rerender({ plans: [{ ...plan(7), name: 'A' }], sites: [site(10, 'A')], has: true });
    expect(result.current.draftFor(A).plan).toEqual({ source: 'master', id: 7 });
  });

  it('消えて別名も無ければ既定へ戻る', () => {
    const { result, rerender } = setup({ plans: [], sites: [site(10, 'A')], has: true });
    act(() => result.current.change(proposalKey(A), { plan: { source: 'site', id: 10 } }));
    rerender({ plans: [], sites: [site(11, 'B')], has: true });
    expect(result.current.draftFor(A).plan).toEqual({ source: 'site', id: 11 });
  });
});
