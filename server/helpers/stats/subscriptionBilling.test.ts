// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { resolveRecordAmount } from './aggregateMoney';
import { JST_OFFSET_MINUTES, type StatDayOptions } from './dayBoundary';
import {
  addMonthsClamped,
  daysBetween,
  daysInMonth,
  expandBillingEvents,
  monthsBetween,
  resolveContractAmount,
  MAX_BILLING_EVENTS_PER_CONTRACT,
  type BillingContract,
  type BillingWindow
} from './subscriptionBilling';

/** 既定の日境界。課金日がこれに依存しないことは専用のケースで固定する */
const JST: StatDayOptions = { tzOffsetMinutes: JST_OFFSET_MINUTES, boundaryHour: 4 };

function contract(over: Partial<BillingContract> = {}): BillingContract {
  return {
    startedAt: '2024-01-10',
    endedAt: null,
    cycle: 'monthly',
    amount: 980,
    currency: 'JPY',
    baseAmount: null,
    baseCurrency: 'JPY',
    ...over
  };
}

/**
 * 既定は「全期間」。`to` は params.ts の `STATS_PERIOD_END` と同じ 9999 年で、
 * now でクランプしないと暴発する状況を既定にしておく。
 */
function billingWindow(over: Partial<BillingWindow> = {}): BillingWindow {
  return {
    from: new Date('1970-01-01T00:00:00.000Z'),
    to: new Date('9999-12-31T00:00:00.000Z'),
    // 正午にするのは TZ オフセットを振ってもカレンダー日が動かないようにするため
    now: new Date('2024-06-15T12:00:00.000Z'),
    dayOptions: JST,
    ...over
  };
}

const daysOf = (events: { day: string }[]) => events.map((e) => e.day);

describe('daysInMonth', () => {
  it('各月の日数を返す', () => {
    expect(daysInMonth(2023, 1)).toBe(31);
    expect(daysInMonth(2023, 4)).toBe(30);
    expect(daysInMonth(2023, 12)).toBe(31);
  });

  it('2 月はうるう年判定に従う', () => {
    expect(daysInMonth(2023, 2)).toBe(28);
    expect(daysInMonth(2024, 2)).toBe(29);
  });

  it('100 年ごとの例外と 400 年ごとの例外を守る', () => {
    // 1900 は閏年でない・2000 は閏年。ここを間違えると 2/29 開始の契約が毎回ずれる
    expect(daysInMonth(1900, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
  });
});

describe('addMonthsClamped', () => {
  it('月末開始はアンカー日を保持し、短い月だけクランプして翌月に戻る', () => {
    // 素朴に「1 ヶ月足す」を繰り返すと 1/31 → 2/28 → 3/28 になり間違う
    expect(addMonthsClamped(31, 2023, 1, 0)).toBe('2023-01-31');
    expect(addMonthsClamped(31, 2023, 1, 1)).toBe('2023-02-28');
    expect(addMonthsClamped(31, 2023, 1, 2)).toBe('2023-03-31');
  });

  it('うるう年の 2 月へは 29 日までクランプする', () => {
    expect(addMonthsClamped(31, 2024, 1, 1)).toBe('2024-02-29');
  });

  it('クランプは日だけを動かし月は動かさない', () => {
    // 月キーがずれないことが kLo/kHi の O(1) 算出の前提
    expect(addMonthsClamped(31, 2023, 1, 1).slice(0, 7)).toBe('2023-02');
  });

  it('年をまたぐ', () => {
    expect(addMonthsClamped(15, 2023, 11, 3)).toBe('2024-02-15');
  });

  it('12 の倍数を足すと同月同日になる（yearly 用）', () => {
    expect(addMonthsClamped(10, 2024, 6, 12)).toBe('2025-06-10');
  });

  it('2/29 のアンカーは平年で 28 に落ちるが 4 年後に 29 へ戻る', () => {
    expect(addMonthsClamped(29, 2024, 2, 12)).toBe('2025-02-28');
    expect(addMonthsClamped(29, 2024, 2, 48)).toBe('2028-02-29');
  });

  it('日と月をゼロ埋めして返す', () => {
    expect(addMonthsClamped(5, 2024, 1, 0)).toBe('2024-01-05');
  });
});

describe('daysBetween', () => {
  it('同じ日なら 0', () => {
    expect(daysBetween('2024-05-10', '2024-05-10')).toBe(0);
  });

  it('日数の差を返す（月・年をまたいでも合う）', () => {
    expect(daysBetween('2024-05-10', '2024-05-11')).toBe(1);
    expect(daysBetween('2024-01-31', '2024-03-01')).toBe(30);
    expect(daysBetween('2023-12-31', '2024-01-01')).toBe(1);
  });

  it('うるう日をまたぐと 1 日多い', () => {
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2);
    expect(daysBetween('2023-02-28', '2023-03-01')).toBe(1);
  });

  it('過去へ向かうと負になる', () => {
    expect(daysBetween('2024-05-11', '2024-05-10')).toBe(-1);
  });
});

describe('monthsBetween', () => {
  it('同じ月なら 0・翌月なら 1', () => {
    expect(monthsBetween('2024-05-10', '2024-05-31')).toBe(0);
    expect(monthsBetween('2024-05-10', '2024-06-01')).toBe(1);
  });

  it('年をまたいで数える', () => {
    expect(monthsBetween('2023-11-10', '2024-02-10')).toBe(3);
  });
});

describe('resolveContractAmount', () => {
  it('baseAmount があれば基準通貨換算額として優先する', () => {
    expect(
      resolveContractAmount(contract({ amount: 9.99, currency: 'USD', baseAmount: 1500 }))
    ).toBe(1500);
  });

  it('baseAmount が無くても通貨が基準通貨と同じなら amount を使う', () => {
    expect(resolveContractAmount(contract({ amount: 1200 }))).toBe(1200);
  });

  it('異通貨で換算額が無い契約は解決できない', () => {
    expect(resolveContractAmount(contract({ amount: 9.99, currency: 'USD' }))).toBeNull();
  });

  it('金額が未入力なら解決できない', () => {
    expect(resolveContractAmount(contract({ amount: null }))).toBeNull();
  });

  it('PriceRecord と同じ規則で解く（規則を写経しない）', () => {
    // 片方だけ通貨規則が変わると支出の合計とサブスクの内訳が食い違う
    const c = contract({ amount: 9.99, currency: 'USD', baseAmount: null, baseCurrency: 'USD' });
    expect(resolveContractAmount(c)).toBe(
      resolveRecordAmount({
        price: c.amount,
        currency: c.currency,
        baseAmount: c.baseAmount,
        baseCurrency: c.baseCurrency
      })
    );
  });
});

describe('expandBillingEvents - monthly', () => {
  it('毎月同じ日に満額のイベントを月キー昇順で立てる', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-03-10', amount: 980 }),
      billingWindow({ now: new Date('2024-06-15T12:00:00.000Z') })
    );

    expect(events).toEqual([
      { month: '2024-03', day: '2024-03-10', amount: 980 },
      { month: '2024-04', day: '2024-04-10', amount: 980 },
      { month: '2024-05', day: '2024-05-10', amount: 980 },
      { month: '2024-06', day: '2024-06-10', amount: 980 }
    ]);
  });

  it('月末開始はアンカー日を保持し、2 月にクランプしても翌月は 31 日に戻る', () => {
    // 素朴に「1 ヶ月足す」を繰り返すと 1/31 → 2/28 → 3/28 と縮んでいく
    const events = expandBillingEvents(
      contract({ startedAt: '2023-01-31' }),
      billingWindow({ now: new Date('2023-04-30T12:00:00.000Z') })
    );

    expect(daysOf(events)).toEqual(['2023-01-31', '2023-02-28', '2023-03-31', '2023-04-30']);
  });

  it('うるう年の 2 月へは 29 日までクランプする', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-01-31' }),
      billingWindow({ now: new Date('2024-03-31T12:00:00.000Z') })
    );

    expect(daysOf(events)).toEqual(['2024-01-31', '2024-02-29', '2024-03-31']);
  });

  it('クランプしても月キーは動かない', () => {
    // 月がずれないことが kLo/kHi を O(1) で求める前提
    const events = expandBillingEvents(
      contract({ startedAt: '2023-01-31' }),
      billingWindow({ now: new Date('2023-03-31T12:00:00.000Z') })
    );

    expect(events.map((e) => e.month)).toEqual(['2023-01', '2023-02', '2023-03']);
  });
});

describe('expandBillingEvents - yearly / once', () => {
  it('yearly は 1 年に 1 回・同月同日に立つ', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2022-05-20', cycle: 'yearly', amount: 5900 }),
      billingWindow({ now: new Date('2024-06-15T12:00:00.000Z') })
    );

    expect(events).toEqual([
      { month: '2022-05', day: '2022-05-20', amount: 5900 },
      { month: '2023-05', day: '2023-05-20', amount: 5900 },
      { month: '2024-05', day: '2024-05-20', amount: 5900 }
    ]);
  });

  it('yearly の 2/29 開始は平年で 2/28 になり 4 年後に 2/29 へ戻る', () => {
    // アンカー 29 を保持する。前回の課金日を足し込むと 2025-02-28 以降ずっと 28 日になる
    const events = expandBillingEvents(
      contract({ startedAt: '2024-02-29', cycle: 'yearly' }),
      billingWindow({ now: new Date('2028-06-15T12:00:00.000Z') })
    );

    expect(daysOf(events)).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29'
    ]);
  });

  it('once は開始日に 1 件だけ立つ', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-02-03', cycle: 'once', amount: 3000 }),
      billingWindow()
    );

    expect(events).toEqual([{ month: '2024-02', day: '2024-02-03', amount: 3000 }]);
  });

  it('once が期間外なら立てない', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-02-03', cycle: 'once' }),
      billingWindow({ from: new Date('2024-03-01T12:00:00.000Z') })
    );

    expect(events).toEqual([]);
  });

  it('once の未来の支払いは立てない', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2025-02-03', cycle: 'once' }),
      billingWindow({ now: new Date('2024-06-15T12:00:00.000Z') })
    );

    expect(events).toEqual([]);
  });
});

describe('expandBillingEvents - 閉区間 [startedAt, endedAt]', () => {
  it('最後の日が課金日の前日ならその課金は立てない', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-01-10', endedAt: '2024-03-09' }),
      billingWindow()
    );

    expect(daysOf(events)).toEqual(['2024-01-10', '2024-02-10']);
  });

  it('最後の日が課金日ちょうどならその課金は立てる', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-01-10', endedAt: '2024-03-10' }),
      billingWindow()
    );

    expect(daysOf(events)).toEqual(['2024-01-10', '2024-02-10', '2024-03-10']);
  });

  it('月途中で解約しても直前の課金は満額（日割りしない）', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-01-10', endedAt: '2024-03-24', amount: 980 }),
      billingWindow()
    );

    expect(events[events.length - 1]).toEqual({
      month: '2024-03',
      day: '2024-03-10',
      amount: 980
    });
  });

  it('開始日と最後の日が同じ 1 日の契約は課金 1 回', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-01-10', endedAt: '2024-01-10' }),
      billingWindow()
    );

    expect(daysOf(events)).toEqual(['2024-01-10']);
  });

  it('最後の日が開始日より前（空の期間）ならイベントは 0 件', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-01-10', endedAt: '2024-01-09' }),
      billingWindow()
    );

    expect(events).toEqual([]);
  });

  it('once は 1 日の契約で 1 回、最後の日が開始日より前なら 0 回', () => {
    const one = expandBillingEvents(
      contract({ cycle: 'once', startedAt: '2024-01-10', endedAt: '2024-01-10' }),
      billingWindow()
    );
    const empty = expandBillingEvents(
      contract({ cycle: 'once', startedAt: '2024-01-10', endedAt: '2024-01-09' }),
      billingWindow()
    );

    expect(daysOf(one)).toEqual(['2024-01-10']);
    expect(empty).toEqual([]);
  });
});

describe('expandBillingEvents - 期間と現在時刻', () => {
  it('from が契約開始よりずっと後でも期間の先頭まで飛ばして返す', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2010-01-10' }),
      billingWindow({
        from: new Date('2024-04-01T12:00:00.000Z'),
        now: new Date('2024-06-15T12:00:00.000Z')
      })
    );

    expect(daysOf(events)).toEqual(['2024-04-10', '2024-05-10', '2024-06-10']);
  });

  it('from が課金日と同じ日なら立てる（左は閉端）', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2010-01-10' }),
      billingWindow({
        from: new Date('2024-05-10T12:00:00.000Z'),
        now: new Date('2024-05-31T12:00:00.000Z')
      })
    );

    expect(daysOf(events)).toEqual(['2024-05-10']);
  });

  it('今日が課金日なら立てる（now は閉端）', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-01-15' }),
      billingWindow({ now: new Date('2024-06-15T12:00:00.000Z') })
    );

    expect(daysOf(events).at(-1)).toBe('2024-06-15');
  });

  it('未来の課金日は立てない', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-01-20' }),
      billingWindow({ now: new Date('2024-06-15T12:00:00.000Z') })
    );

    expect(daysOf(events).at(-1)).toBe('2024-05-20');
  });

  it('未来開始の契約は 1 件も立てない', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2025-01-10' }),
      billingWindow({ now: new Date('2024-06-15T12:00:00.000Z') })
    );

    expect(events).toEqual([]);
  });

  it('to が 9999-12-31 でも now でクランプされ暴発しない', () => {
    // STATS_PERIOD_END をそのまま使うと継続中の monthly 契約が約 96,000 件になる
    const events = expandBillingEvents(
      contract({ startedAt: '2020-01-10' }),
      billingWindow({
        to: new Date('9999-12-31T00:00:00.000Z'),
        now: new Date('2024-06-15T12:00:00.000Z')
      })
    );

    expect(events.length).toBeLessThanOrEqual(MAX_BILLING_EVENTS_PER_CONTRACT);
    // 2020-01 から 2024-06 までの 54 ヶ月（6/10 は到来済み）
    expect(events).toHaveLength(54);
  });

  it('now まで 1200 ヶ月を超える契約は上限で打ち切る', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '1800-01-10' }),
      billingWindow({ now: new Date('9999-12-31T00:00:00.000Z') })
    );

    expect(events).toHaveLength(MAX_BILLING_EVENTS_PER_CONTRACT);
  });

  it('to が契約終了より後でも最後の日までしか立てない', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-01-10', endedAt: '2024-03-31' }),
      billingWindow({ now: new Date('2024-12-15T12:00:00.000Z') })
    );

    expect(daysOf(events)).toEqual(['2024-01-10', '2024-02-10', '2024-03-10']);
  });
});

describe('expandBillingEvents - 金額が解決できない契約', () => {
  it('異通貨で換算額が無い契約は丸ごと落とす（合計からも件数からも）', () => {
    // 0 円として数えるとランニングコストも平均額も壊れる
    const events = expandBillingEvents(
      contract({ amount: 9.99, currency: 'USD', baseAmount: null }),
      billingWindow()
    );

    expect(events).toEqual([]);
  });

  it('金額が未入力の契約も丸ごと落とす', () => {
    expect(expandBillingEvents(contract({ amount: null }), billingWindow())).toEqual([]);
  });

  it('換算額があれば基準通貨の金額で立てる', () => {
    const events = expandBillingEvents(
      contract({ startedAt: '2024-05-10', amount: 9.99, currency: 'USD', baseAmount: 1500 }),
      billingWindow({ now: new Date('2024-05-31T12:00:00.000Z') })
    );

    expect(events).toEqual([{ month: '2024-05', day: '2024-05-10', amount: 1500 }]);
  });
});

describe('expandBillingEvents - TZ と日境界に依存しない', () => {
  it('tzOffsetMinutes を変えても課金日は同じ', () => {
    // 契約日はカレンダー日なので TZ で動いてはいけない。from/to/now は正午にしてあり
    // オフセットを振ってもカレンダー日は動かない
    const run = (tzOffsetMinutes: number) =>
      daysOf(
        expandBillingEvents(
          contract({ startedAt: '2024-01-31' }),
          billingWindow({
            now: new Date('2024-04-30T12:00:00.000Z'),
            dayOptions: { tzOffsetMinutes, boundaryHour: 4 }
          })
        )
      );

    const expected = ['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30'];
    expect(run(0)).toEqual(expected);
    expect(run(540)).toEqual(expected);
    expect(run(-300)).toEqual(expected);
  });

  it('boundaryHour を変えても課金日は動かない', () => {
    // 日境界（既定 JST 04:00）を課金日へ当てると課金月が丸ごと 1 ヶ月ずれる。
    // 比較用の日文字列は boundaryHour を 0 で潰して作ること
    const run = (boundaryHour: number) =>
      daysOf(
        expandBillingEvents(
          contract({ startedAt: '2024-03-01' }),
          billingWindow({
            now: new Date('2024-05-01T12:00:00.000Z'),
            dayOptions: { tzOffsetMinutes: JST_OFFSET_MINUTES, boundaryHour }
          })
        )
      );

    const expected = ['2024-03-01', '2024-04-01', '2024-05-01'];
    expect(run(0)).toEqual(expected);
    expect(run(4)).toEqual(expected);
    expect(run(23)).toEqual(expected);
  });

  it('月初開始の契約が前月へ落ちない', () => {
    // 罠そのもの: 日境界 04:00 を当てると 2026-03-01 が 2026-02-28 になり課金月が 1 ヶ月ずれる
    const events = expandBillingEvents(
      contract({ startedAt: '2026-03-01' }),
      billingWindow({ now: new Date('2026-03-15T12:00:00.000Z') })
    );

    expect(events).toEqual([{ month: '2026-03', day: '2026-03-01', amount: 980 }]);
  });
});
