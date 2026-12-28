// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { foldPayments } from './foldPayments';
import type { BillingPeriod } from '../../subscriptionContracts/billingPeriod';
import { planPaymentProposals, type PlanContract, type PlanPayment } from './planPaymentProposals';

let nextId = 1;
function pay(paidDay: string, over: Partial<PlanPayment> = {}): PlanPayment {
  return {
    id: nextId++,
    paidDay,
    paidAtMs: Date.parse(`${paidDay}T12:00:00+09:00`),
    amount: 500,
    currency: 'JPY',
    contractId: null,
    skipped: false,
    ...over
  };
}

function contract(over: Partial<PlanContract> = {}): PlanContract {
  return {
    id: 100,
    cycle: 'monthly',
    startedAt: '2026-01-10',
    endedAt: null,
    amount: 500,
    currency: 'JPY',
    planId: null,
    dismissedEndDay: null,
    ...over
  };
}

const TODAY = '2026-03-15';
function plan(
  payments: PlanPayment[],
  contracts: PlanContract[] = [],
  today = TODAY,
  billingPeriod: BillingPeriod = 'rolling'
) {
  return planPaymentProposals({
    periods: foldPayments(payments, today, billingPeriod),
    payments,
    contracts,
    today,
    billingPeriod
  });
}

describe('planPaymentProposals: new', () => {
  it('期間内がすべて未取り込みなら、契約を作る案（new）', () => {
    const ps = [pay('2026-01-10'), pay('2026-02-10'), pay('2026-03-10')];
    expect(plan(ps)).toEqual([
      {
        kind: 'new',
        cycle: 'monthly',
        startedAt: '2026-01-10',
        endedAt: null,
        amount: 500,
        currency: 'JPY',
        paymentIds: ps.map((p) => p.id)
      }
    ]);
  });

  it('once の期間も new（endedAt は無い）', () => {
    const ps = [pay('2026-01-10', { amount: 500 }), pay('2026-01-20', { amount: 1000 })];
    const proposals = plan(ps);
    expect(proposals.map((p) => [p.kind, 'cycle' in p ? p.cycle : null])).toEqual([
      ['new', 'once'],
      ['new', 'once']
    ]);
    expect(proposals[0]).not.toHaveProperty('endedAt');
  });
});

describe('planPaymentProposals: extend', () => {
  it('一部が契約 C に取り込み済みで残りが未取り込み: 未取り込みだけを C に結ぶ（終わりが同じなら更新なし）', () => {
    const imported = [
      pay('2026-01-10', { contractId: 100 }),
      pay('2026-02-10', { contractId: 100 })
    ];
    const fresh = pay('2026-03-10');
    const proposals = plan([...imported, fresh], [contract({ endedAt: null })]);
    expect(proposals).toEqual([
      {
        kind: 'extend',
        contractId: 100,
        cycle: 'monthly',
        startedAt: '2026-01-10',
        endedAt: null,
        endUpdate: null,
        amount: 500,
        currency: 'JPY',
        paymentIds: [fresh.id]
      }
    ]);
  });

  it('C の終わりが算出値と違えば終わりの更新も案に入れる（終了と判定した契約が継続中へ戻る）', () => {
    const imported = [
      pay('2026-01-10', { contractId: 100 }),
      pay('2026-02-10', { contractId: 100 })
    ];
    const fresh = pay('2026-03-10');
    // 初回取り込み時（2/10 まで）は終わり 3/10 で「終了」と判定されていた
    const [p] = plan([...imported, fresh], [contract({ endedAt: '2026-03-09' })]);
    expect(p).toMatchObject({
      kind: 'extend',
      contractId: 100,
      paymentIds: [fresh.id],
      endUpdate: { endedAt: null }
    });
  });

  it('終わりが日付同士で違うときは新しい終わりを入れる', () => {
    const imported = [pay('2026-01-10', { contractId: 100 })];
    const fresh = pay('2026-02-10');
    const [p] = plan([...imported, fresh], [contract({ endedAt: '2026-02-09' })], '2026-12-01');
    expect(p).toMatchObject({ kind: 'extend', endUpdate: { endedAt: '2026-03-09' } });
  });
});

describe('planPaymentProposals: review・出さない・skipped', () => {
  it('複数の契約にまたがって取り込み済みなら review（自動の案は出さない）', () => {
    const ps = [
      pay('2026-01-10', { contractId: 100 }),
      pay('2026-02-10', { contractId: 101 }),
      pay('2026-03-10')
    ];
    const proposals = plan(ps, [
      contract({ id: 100, endedAt: '2026-11-30' }),
      contract({ id: 101, endedAt: '2026-11-30' })
    ]);
    expect(proposals).toEqual([
      {
        kind: 'review',
        startedAt: '2026-01-10',
        amount: 500,
        currency: 'JPY',
        paymentIds: ps.map((p) => p.id),
        contractIds: [100, 101]
      }
    ]);
  });

  it('2 つの契約にまたがっても、未取り込みが skipped だけなら review を出さない（すべて取り込み済みと同じ扱い）', () => {
    const ps = [
      pay('2026-01-15', { contractId: 100 }),
      pay('2026-02-15', { skipped: true }),
      pay('2026-03-15', { contractId: 101 })
    ];
    const proposals = plan(ps, [
      contract({ id: 100, endedAt: '2026-11-30' }),
      contract({ id: 101, endedAt: '2026-11-30' })
    ]);
    expect(proposals).toEqual([]);
  });

  it('2 つの契約にまたがり、未取り込みが 1 件でも残っていれば review（skipped は含めない）', () => {
    const fresh = pay('2026-02-15');
    const ps = [
      pay('2026-01-15', { contractId: 100 }),
      fresh,
      pay('2026-03-15', { contractId: 101 }),
      pay('2026-04-15', { skipped: true })
    ];
    const proposals = plan(ps, [
      contract({ id: 100, endedAt: '2026-11-30' }),
      contract({ id: 101, endedAt: '2026-11-30' })
    ]);
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({ kind: 'review', contractIds: [100, 101] });
    expect((proposals[0].paymentIds as number[]).includes(ps[3].id)).toBe(false);
  });

  it('すべて取り込み済みで期間も一致なら何も出さない', () => {
    const ps = [
      pay('2026-01-10', { contractId: 100 }),
      pay('2026-02-10', { contractId: 100 }),
      pay('2026-03-10', { contractId: 100 })
    ];
    expect(plan(ps, [contract({ endedAt: null })])).toEqual([]);
  });

  it('skipped の決済は案に出ない（畳みは全決済に掛けるので、期間はずれない）', () => {
    const a = pay('2026-01-10');
    const skipped = pay('2026-02-10', { skipped: true });
    const c = pay('2026-03-10');
    const [p] = plan([a, skipped, c]);
    // 2 月を除かずに畳むので 1 つの期間のまま。案には skipped を含めない
    expect(p).toMatchObject({ kind: 'new', startedAt: '2026-01-10', paymentIds: [a.id, c.id] });
  });

  it('期間の決済がすべて skipped なら案が出ない', () => {
    expect(plan([pay('2026-01-10', { skipped: true })])).toEqual([]);
  });
});

describe('planPaymentProposals: end（止まった検知）', () => {
  const linked = (days: string[]) => days.map((d) => pay(d, { contractId: 100 }));

  it('継続中の契約で、最後の決済日から算出した最後の日が today の前日以前なら end を出す', () => {
    const ps = linked(['2026-01-10', '2026-02-10']); // 算出した最後の日 = 2026-03-09
    const proposals = plan(ps, [contract()], '2026-03-10');
    expect(proposals.filter((p) => p.kind === 'end')).toEqual([
      {
        kind: 'end',
        contractId: 100,
        cycle: 'monthly',
        startedAt: '2026-01-10',
        endedAt: '2026-03-09',
        amount: 500,
        currency: 'JPY',
        paymentIds: ps.map((p) => p.id)
      }
    ]);
  });

  it('最後の日 == today ならまだ止まっていないので出さない', () => {
    const ps = linked(['2026-01-10', '2026-02-10']);
    expect(plan(ps, [contract()], '2026-03-09')).toEqual([]);
  });

  it('終わりは契約の開始日のアンカーで算出する（1/31 始まり）', () => {
    const ps = linked(['2026-01-31', '2026-02-28', '2026-03-31']);
    const proposals = plan(ps, [contract({ startedAt: '2026-01-31' })], '2026-04-30');
    expect(proposals.find((p) => p.kind === 'end')).toMatchObject({ endedAt: '2026-04-29' });
  });

  it('手入力の契約（決済が 1 件も結ばれていない）は対象外', () => {
    expect(plan([], [contract()], '2030-01-01')).toEqual([]);
  });

  it('すでに終了している契約（endedAt あり）は対象外', () => {
    const ps = linked(['2026-01-10']);
    expect(plan(ps, [contract({ endedAt: '2026-02-09' })], '2030-01-01')).toEqual([]);
  });

  it('同じ契約への extend があるときは end を出さない（矛盾する案を避ける）', () => {
    const imported = linked(['2026-01-10', '2026-02-10']);
    const fresh = pay('2026-03-10');
    const proposals = plan([...imported, fresh], [contract()], '2026-03-15');
    expect(proposals.map((p) => p.kind)).toEqual(['extend']);
  });
});

describe('planPaymentProposals: end の見送り（dismissedEndDay）', () => {
  const linked = (days: string[]) => days.map((d) => pay(d, { contractId: 100 }));

  it('算出した終わりが dismissedEndDay と同じなら end を出さない', () => {
    const ps = linked(['2026-01-10', '2026-02-10']); // 算出した最後の日 = 2026-03-09
    const proposals = plan(ps, [contract({ dismissedEndDay: '2026-03-09' })], '2026-03-15');
    expect(proposals).toEqual([]);
  });

  it('dismissedEndDay と違えば出す（次の決済が結ばれて終わりが動いたら、印は効かない）', () => {
    const ps = linked(['2026-01-10', '2026-02-10', '2026-03-10']); // 算出した最後の日 = 2026-04-09
    const proposals = plan(ps, [contract({ dismissedEndDay: '2026-03-09' })], '2026-04-20');
    expect(proposals.map((p) => [p.kind, p.kind === 'end' ? p.endedAt : null])).toEqual([
      ['end', '2026-04-09']
    ]);
  });

  it('印が無い（null）契約は従来どおり出す', () => {
    const ps = linked(['2026-01-10', '2026-02-10']);
    expect(plan(ps, [contract({ dismissedEndDay: null })], '2026-03-15')).toHaveLength(1);
  });
});

describe('planPaymentProposals: 並び', () => {
  it('開始日の昇順で出す', () => {
    const later = [pay('2026-02-05', { amount: 900 })];
    const earlier = [pay('2026-01-05', { amount: 700 })];
    const proposals = plan([...later, ...earlier]);
    expect(proposals.map((p) => p.startedAt)).toEqual(['2026-01-05', '2026-02-05']);
  });
});

describe('planPaymentProposals: 月末締め（monthEnd）', () => {
  const linked = (days: string[]) => days.map((d) => pay(d, { contractId: 100 }));

  it('new: 終わりは最後の決済の月の月末（継続中なら null）', () => {
    const ps = [pay('2026-01-15'), pay('2026-02-15')];
    expect(plan(ps, [], '2026-03-15', 'monthEnd')).toMatchObject([
      { kind: 'new', startedAt: '2026-01-15', endedAt: '2026-02-28' }
    ]);
    const thisMonth = [pay('2026-01-15'), pay('2026-02-15'), pay('2026-03-01')];
    expect(plan(thisMonth, [], '2026-03-15', 'monthEnd')).toMatchObject([
      { kind: 'new', endedAt: null }
    ]);
  });

  it('end: 結ばれた最後の決済の月の月末（rolling なら 3/9）', () => {
    const ps = linked(['2026-01-10', '2026-02-10']);
    const proposals = plan(ps, [contract()], '2026-03-10', 'monthEnd');
    expect(proposals.filter((p) => p.kind === 'end')).toMatchObject([{ endedAt: '2026-02-28' }]);
  });

  it('end: 最後の日 == today ならまだ止まっていないので出さない', () => {
    const ps = linked(['2026-01-10', '2026-02-10']);
    expect(plan(ps, [contract()], '2026-02-28', 'monthEnd')).toEqual([]);
  });

  it('extend: 契約の終わりが月末と違えば endUpdate で更新する', () => {
    const imported = linked(['2026-01-10']);
    const fresh = pay('2026-02-10');
    const [p] = plan(
      [...imported, fresh],
      [contract({ endedAt: '2026-01-31' })],
      '2026-04-01',
      'monthEnd'
    );
    expect(p).toMatchObject({ kind: 'extend', endUpdate: { endedAt: '2026-02-28' } });
  });
});
