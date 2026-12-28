// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { foldPayments, type FoldPayment, type FoldedPeriod } from './foldPayments';
import { expandBillingEvents } from '../../stats/subscriptionBilling';
import { JST_OFFSET_MINUTES } from '../../stats/dayBoundary';

let nextId = 1;
function pay(paidDay: string, amount = 500, over: Partial<FoldPayment> = {}): FoldPayment {
  return {
    id: nextId++,
    paidDay,
    paidAtMs: Date.parse(`${paidDay}T12:00:00+09:00`),
    amount,
    currency: 'JPY',
    ...over
  };
}

const TODAY = '2026-06-01';
const fold = (payments: FoldPayment[], today = TODAY) => foldPayments(payments, today, 'rolling');
const foldEnd = (payments: FoldPayment[], today = TODAY) =>
  foldPayments(payments, today, 'monthEnd');
const summary = (periods: FoldedPeriod[]) =>
  periods.map((p) => [
    p.cycle,
    p.startedAt,
    p.cycle === 'monthly' ? p.endedAt : undefined,
    p.amount
  ]);

describe('foldPayments: 連続する決済', () => {
  it('連続 3 か月は 1 つの monthly。最後の日は 3 件ぶん先の前日（4/9）', () => {
    const ps = [pay('2026-01-10'), pay('2026-02-10'), pay('2026-03-10')];
    expect(fold(ps)).toEqual([
      {
        cycle: 'monthly',
        startedAt: '2026-01-10',
        endedAt: '2026-04-09',
        amount: 500,
        currency: 'JPY',
        paymentIds: ps.map((p) => p.id)
      }
    ]);
  });

  it('月末アンカー: 1/31・2/28・3/31 の最後の日は 4/29（最後の決済日 + 1 か月ではない）', () => {
    const [p] = fold([pay('2026-01-31'), pay('2026-02-28'), pay('2026-03-31')]);
    expect(p).toMatchObject({ cycle: 'monthly', startedAt: '2026-01-31', endedAt: '2026-04-29' });
  });

  it('うるう年: 2024-01-31・02-29・03-31 の最後の日は 04-29', () => {
    const [p] = fold([pay('2024-01-31'), pay('2024-02-29'), pay('2024-03-31')], '2024-12-01');
    expect(p).toMatchObject({ endedAt: '2024-04-29' });
  });

  it('うるう年の 29 日アンカー: 2024-01-29・02-29・03-29 の最後の日は 04-28', () => {
    const [p] = fold([pay('2024-01-29'), pay('2024-02-29'), pay('2024-03-29')], '2024-12-01');
    expect(p).toMatchObject({ startedAt: '2024-01-29', endedAt: '2024-04-28' });
  });

  it('平年の 2 月は 28 日: 2025-01-29・02-28・03-29 の最後の日は 04-28', () => {
    const [p] = fold([pay('2025-01-29'), pay('2025-02-28'), pay('2025-03-29')], '2025-12-01');
    expect(p).toMatchObject({ endedAt: '2025-04-28' });
  });

  it('決済日が月内でずれても月が連続していれば同じ期間（開始日のアンカーで終わりが決まる）', () => {
    const [p] = fold([pay('2026-01-10'), pay('2026-02-25'), pay('2026-03-02')]);
    expect(p).toMatchObject({ cycle: 'monthly', startedAt: '2026-01-10', endedAt: '2026-04-09' });
  });

  it('年をまたいでも連続（12 月 → 1 月）', () => {
    const [p] = fold([pay('2025-12-15'), pay('2026-01-15')]);
    expect(p).toMatchObject({ startedAt: '2025-12-15', endedAt: '2026-02-14' });
  });
});

describe('foldPayments: 空き・同じ月・1 件だけ', () => {
  it('1 か月空いたら期間を閉じて新しく始める', () => {
    const periods = fold([pay('2026-01-10'), pay('2026-02-10'), pay('2026-04-10')]);
    expect(summary(periods)).toEqual([
      ['monthly', '2026-01-10', '2026-03-09', 500],
      ['monthly', '2026-04-10', '2026-05-09', 500]
    ]);
  });

  it('同じ月に同額が 2 回: 1 件目は期間・2 件目は once', () => {
    const a = pay('2026-01-10');
    const b = pay('2026-01-20');
    const periods = fold([a, b]);
    expect(periods).toEqual([
      expect.objectContaining({ cycle: 'monthly', paymentIds: [a.id], endedAt: '2026-02-09' }),
      { cycle: 'once', startedAt: '2026-01-20', amount: 500, currency: 'JPY', paymentIds: [b.id] }
    ]);
  });

  it('同じ月に別額: 1 件ずつの期間は once になる（上乗せ・差額の可能性）', () => {
    const periods = fold([pay('2026-01-10', 500), pay('2026-01-20', 1000)]);
    expect(summary(periods)).toEqual([
      ['once', '2026-01-10', undefined, 500],
      ['once', '2026-01-20', undefined, 1000]
    ]);
  });

  it('1 件だけで同じ月に別額が無ければ 1 か月の monthly', () => {
    expect(summary(fold([pay('2026-02-10')]))).toEqual([
      ['monthly', '2026-02-10', '2026-03-09', 500]
    ]);
  });

  it('決済が無ければ空', () => {
    expect(fold([])).toEqual([]);
  });

  it('同じ日の同額 2 件は paidAtMs・id の順で並び、2 件目が once', () => {
    const day = '2026-01-10';
    const late = pay(day, 500, { paidAtMs: Date.parse(`${day}T20:00:00+09:00`) });
    const early = pay(day, 500, { paidAtMs: Date.parse(`${day}T08:00:00+09:00`) });
    const periods = fold([late, early]);
    expect(periods[0]).toMatchObject({ cycle: 'monthly', paymentIds: [early.id] });
    expect(periods[1]).toMatchObject({ cycle: 'once', paymentIds: [late.id] });
  });
});

describe('foldPayments: 額の変更', () => {
  it('次の額の期間が (最後の決済日, 自然な最後の日] の中で始まるなら、最後の日をその開始日の前日に詰める', () => {
    const periods = fold(
      [
        pay('2026-01-20', 500),
        pay('2026-02-20', 500),
        pay('2026-03-20', 500),
        pay('2026-04-05', 1000),
        pay('2026-05-05', 1000)
      ],
      '2026-12-01'
    );
    expect(summary(periods)).toEqual([
      ['monthly', '2026-01-20', '2026-04-04', 500],
      ['monthly', '2026-04-05', '2026-06-04', 1000]
    ]);
  });

  it('次の額が自然な最後の日の翌日以降に始まるなら詰めない', () => {
    const periods = fold([
      pay('2026-01-20', 500),
      pay('2026-02-20', 500),
      pay('2026-03-20', 1000),
      pay('2026-04-20', 1000)
    ]);
    expect(summary(periods)).toEqual([
      ['monthly', '2026-01-20', '2026-03-19', 500],
      ['monthly', '2026-03-20', '2026-05-19', 1000]
    ]);
  });

  it('通貨が違う期間同士は詰めない', () => {
    const periods = fold([
      pay('2026-01-20', 500),
      pay('2026-02-20', 500),
      pay('2026-03-20', 500),
      pay('2026-04-05', 5, { currency: 'USD' }),
      pay('2026-05-05', 5, { currency: 'USD' })
    ]);
    expect(periods.find((p) => p.currency === 'JPY')).toMatchObject({ endedAt: '2026-04-19' });
  });

  it('通貨違いは別の期間（同額でも混ぜない）', () => {
    const periods = fold([
      pay('2026-01-10', 5, { currency: 'USD' }),
      pay('2026-02-10', 5, { currency: 'USD' }),
      pay('2026-01-12', 5),
      pay('2026-02-12', 5)
    ]);
    expect(periods.map((p) => [p.currency, p.paymentIds.length])).toEqual([
      ['USD', 2],
      ['JPY', 2]
    ]);
  });

  it('0 円も 1 つの額として畳む', () => {
    const [p] = fold([pay('2026-01-10', 0), pay('2026-02-10', 0)]);
    expect(p).toMatchObject({ cycle: 'monthly', amount: 0, endedAt: '2026-03-09' });
  });
});

describe('foldPayments: 継続中の境目と並び', () => {
  const ps = () => [pay('2026-01-10'), pay('2026-02-10')]; // 最後の日 = 2026-03-09

  it('最後の日が today の前日なら終了（endedAt あり）', () => {
    expect(fold(ps(), '2026-03-10')[0]).toMatchObject({ endedAt: '2026-03-09' });
  });

  it('最後の日 == today は継続中（endedAt が null）', () => {
    expect(fold(ps(), '2026-03-09')[0]).toMatchObject({ cycle: 'monthly', endedAt: null });
  });

  it('入力の並びが乱れていても同じ結果になる', () => {
    const sorted = [
      pay('2026-01-10'),
      pay('2026-02-10'),
      pay('2026-03-10'),
      pay('2026-03-20', 300),
      pay('2026-05-10')
    ];
    const shuffled = [sorted[4], sorted[2], sorted[0], sorted[3], sorted[1]];
    expect(fold(shuffled)).toEqual(fold(sorted));
  });

  it('出力は開始日の昇順で、同じ日なら monthly → once', () => {
    const periods = fold([
      pay('2026-01-10', 1000), // 同じ月に別額があるので once
      pay('2026-02-10', 500),
      pay('2026-01-10', 500)
    ]);
    expect(periods.map((p) => [p.startedAt, p.cycle])).toEqual([
      ['2026-01-10', 'monthly'],
      ['2026-01-10', 'once']
    ]);
  });
});

/** 畳んだ期間を expandBillingEvents で展開した月ごとの合計と、元の決済の月ごとの合計を比べる */
function monthlyTotals(entries: { month: string; amount: number }[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const e of entries) totals[e.month] = (totals[e.month] ?? 0) + e.amount;
  return totals;
}

function expandedTotals(periods: FoldedPeriod[], today: string): Record<string, number> {
  return monthlyTotals(expandedEvents(periods, today));
}

function expandedCount(periods: FoldedPeriod[], today: string): number {
  return expandedEvents(periods, today).length;
}

function expandedEvents(periods: FoldedPeriod[], today: string) {
  const now = new Date(`${today}T12:00:00+09:00`);
  const events = periods.flatMap((p) =>
    expandBillingEvents(
      {
        startedAt: p.startedAt,
        endedAt: p.cycle === 'monthly' ? p.endedAt : null,
        cycle: p.cycle,
        amount: p.amount,
        currency: p.currency,
        baseAmount: null,
        baseCurrency: p.currency
      },
      {
        from: new Date('1970-01-01T00:00:00.000Z'),
        to: new Date('9999-12-31T00:00:00.000Z'),
        now,
        dayOptions: { tzOffsetMinutes: JST_OFFSET_MINUTES, boundaryHour: 4 }
      }
    )
  );
  return events;
}

describe('foldPayments: 不変条件（展開した月ごとの合計 = 元の決済の月ごとの合計）', () => {
  const cases: Record<string, FoldPayment[]> = {
    連続: [pay('2026-01-10'), pay('2026-02-10'), pay('2026-03-10')],
    月末アンカー: [pay('2026-01-31'), pay('2026-02-28'), pay('2026-03-31')],
    うるう年: [pay('2024-01-29'), pay('2024-02-29'), pay('2024-03-29')],
    空き: [pay('2026-01-10'), pay('2026-02-10'), pay('2026-04-10'), pay('2026-05-10')],
    額の変更_重なり: [
      pay('2026-01-20', 500),
      pay('2026-02-20', 500),
      pay('2026-03-20', 500),
      pay('2026-04-05', 1000),
      pay('2026-05-05', 1000)
    ],
    額の変更_重ならない: [pay('2026-01-20', 500), pay('2026-02-20', 500), pay('2026-03-20', 1000)],
    同じ月に別額と同額: [
      pay('2026-01-10', 500),
      pay('2026-01-20', 1000),
      pay('2026-02-10', 500),
      pay('2026-02-12', 500),
      pay('2026-03-10', 500)
    ],
    単発と継続: [pay('2026-01-10'), pay('2026-02-10'), pay('2026-02-15', 300), pay('2026-03-10')]
  };

  it.each(Object.entries(cases))('%s', (_name, payments) => {
    const periods = fold(payments, '2027-01-01');
    expect(expandedTotals(periods, '2027-01-01')).toEqual(
      monthlyTotals(payments.map((p) => ({ month: p.paidDay.slice(0, 7), amount: p.amount })))
    );
  });

  // 月末締めでも統計は変わらない: 月の途中に始まる・月初に払う・月末の起点 7/31 を含めて確かめる
  const monthEndCases: Record<string, FoldPayment[]> = {
    ...cases,
    月の途中に始まる: [pay('2026-01-15'), pay('2026-02-20'), pay('2026-03-05')],
    月初に払う: [pay('2026-01-01'), pay('2026-02-01'), pay('2026-03-01')],
    月末の起点_7_31: [pay('2025-07-31'), pay('2025-08-31'), pay('2025-09-30'), pay('2025-10-31')]
  };

  it.each(Object.entries(monthEndCases))('monthEnd: %s', (_name, payments) => {
    const periods = foldEnd(payments, '2027-01-01');
    expect(expandedTotals(periods, '2027-01-01')).toEqual(
      monthlyTotals(payments.map((p) => ({ month: p.paidDay.slice(0, 7), amount: p.amount })))
    );
    expect(expandedCount(periods, '2027-01-01')).toBe(payments.length);
  });
});

describe('foldPayments: 月末締め（monthEnd）', () => {
  it('最後の日は最後の決済の月の月末。始まりは最初の決済日のまま（7/15・8/1・9/1 → 7/15〜9/30）', () => {
    const ps = [pay('2026-07-15'), pay('2026-08-01'), pay('2026-09-01')];
    expect(foldEnd(ps, '2026-12-01')).toEqual([
      {
        cycle: 'monthly',
        startedAt: '2026-07-15',
        endedAt: '2026-09-30',
        amount: 500,
        currency: 'JPY',
        paymentIds: ps.map((p) => p.id)
      }
    ]);
  });

  it('今月の決済があれば継続中（月末 >= today）', () => {
    const ps = [pay('2026-04-10'), pay('2026-05-10'), pay('2026-06-01')];
    expect(summary(foldEnd(ps, '2026-06-01'))).toEqual([['monthly', '2026-04-10', null, 500]]);
  });

  it('先月で止まっていれば先月末で終了', () => {
    const ps = [pay('2026-03-10'), pay('2026-04-10'), pay('2026-05-10')];
    expect(summary(foldEnd(ps, '2026-06-01'))).toEqual([
      ['monthly', '2026-03-10', '2026-05-31', 500]
    ]);
  });

  it('額が変わるとき、月末が次の開始より後なら次の開始の前日に詰める', () => {
    const ps = [
      pay('2026-01-20', 500),
      pay('2026-02-20', 500),
      pay('2026-03-20', 500),
      pay('2026-03-25', 1000),
      pay('2026-04-25', 1000)
    ];
    // 500 円の月末は 3/31 だが、3/25 開始の 1000 円が (3/20, 3/31] に入るので 3/24 に詰める
    expect(summary(foldEnd(ps, '2026-12-01'))).toEqual([
      ['monthly', '2026-01-20', '2026-03-24', 500],
      ['monthly', '2026-03-25', '2026-04-30', 1000]
    ]);
  });

  it('額が変わっても月末より後に次が始まるなら詰めない', () => {
    const ps = [pay('2026-01-20', 500), pay('2026-02-20', 500), pay('2026-03-05', 1000)];
    expect(summary(foldEnd(ps, '2026-12-01'))).toEqual([
      ['monthly', '2026-01-20', '2026-02-28', 500],
      ['monthly', '2026-03-05', '2026-03-31', 1000]
    ]);
  });
});
