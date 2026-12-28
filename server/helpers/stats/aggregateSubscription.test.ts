// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { JST_OFFSET_MINUTES, type StatDayOptions } from './dayBoundary';
import {
  aggregateSubscription,
  type AggregateSubscriptionInput,
  type SubscriptionContentRow,
  type SubscriptionContractRow
} from './aggregateSubscription';

const JST: StatDayOptions = { tzOffsetMinutes: JST_OFFSET_MINUTES, boundaryHour: 4 };
const HOUR_MS = 3_600_000;

/**
 * 既定は「プラン 1 のサブスク作品」。`subscriptionPlanId` を持てば `hasSubscription` は自明だが、
 * プラン紐付けの無いサブスク作品（作家だけ設定）もあるので別フィールドで持つ
 */
function subContent(
  over: Partial<SubscriptionContentRow> & { id: number }
): SubscriptionContentRow {
  return {
    parentContentId: null,
    platformId: null,
    subscriptionPlanId: null,
    hasSubscription: over.subscriptionPlanId !== undefined && over.subscriptionPlanId !== null,
    ...over
  };
}

/** 既定は「プラン 1 への継続中 monthly 契約」 */
function contract(over: Partial<SubscriptionContractRow> = {}): SubscriptionContractRow {
  return {
    id: 1,
    planId: 1,
    platformId: null,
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

function input(over: Partial<AggregateSubscriptionInput> = {}): AggregateSubscriptionInput {
  return {
    contracts: [],
    contents: [],
    plans: [{ id: 1, name: 'プランA' }],
    platforms: [{ id: 1, name: 'サービスX' }],
    viewedMsByRootId: new Map(),
    lastViewedAtByRootId: new Map(),
    lastAcquiredAtByContentId: new Map(),
    from: new Date('1970-01-01T00:00:00.000Z'),
    to: new Date('9999-12-31T00:00:00.000Z'),
    now: new Date('2024-06-15T12:00:00.000Z'),
    dayOptions: JST,
    idleDays: 90,
    ...over
  };
}

describe('aggregateSubscription - running（継続中の固定費）', () => {
  it('継続中 monthly の満額を月額へ足し、年換算は 12 倍', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ amount: 980 }), contract({ id: 2, amount: 500 })] })
    );

    expect(result.running).toEqual({ monthlyAmount: 1480, yearlyAmount: 17760, activeCount: 2 });
  });

  it('yearly は 1/12 を月額として数える', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ cycle: 'yearly', amount: 12000 })] })
    );

    expect(result.running).toEqual({ monthlyAmount: 1000, yearlyAmount: 12000, activeCount: 1 });
  });

  it('once は固定費ではないので数えない', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ cycle: 'once', amount: 3000 })] })
    );

    expect(result.running).toEqual({ monthlyAmount: 0, yearlyAmount: 0, activeCount: 0 });
  });

  it('解約済みの契約は数えない', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ endedAt: '2024-04-30' })] })
    );

    expect(result.running.activeCount).toBe(0);
  });

  it('未来開始の契約はまだ固定費になっていないので数えない', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-08-01' })],
        now: new Date('2024-06-15T12:00:00.000Z')
      })
    );

    expect(result.running.activeCount).toBe(0);
  });

  it('金額が解決できない契約は数えない', () => {
    // 0 円として数えるとランニングコストが実態より安く見える
    const result = aggregateSubscription(
      input({ contracts: [contract({ amount: 9.99, currency: 'USD', baseAmount: null })] })
    );

    expect(result.running).toEqual({ monthlyAmount: 0, yearlyAmount: 0, activeCount: 0 });
  });

  it('期間で絞っても継続中の固定費は変わらない（現在の状態を示す指標のため）', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract()],
        from: new Date('2024-06-01T12:00:00.000Z'),
        to: new Date('2024-06-30T12:00:00.000Z')
      })
    );

    expect(result.running.activeCount).toBe(1);
  });
});

describe('aggregateSubscription - 期間内の課金', () => {
  it('全契約の課金イベントを月キー昇順で束ね、総額を出す', () => {
    const result = aggregateSubscription(
      input({
        contracts: [
          contract({ id: 1, startedAt: '2024-04-10', amount: 980 }),
          contract({ id: 2, platformId: 1, planId: null, startedAt: '2024-05-20', amount: 500 })
        ],
        now: new Date('2024-06-15T12:00:00.000Z')
      })
    );

    // 契約2の 6/20 はまだ到来していない（now = 6/15）
    expect(result.events).toEqual([
      { month: '2024-04', day: '2024-04-10', amount: 980 },
      { month: '2024-05', day: '2024-05-10', amount: 980 },
      { month: '2024-05', day: '2024-05-20', amount: 500 },
      { month: '2024-06', day: '2024-06-10', amount: 980 }
    ]);
    expect(result.total).toBe(3440);
  });

  it('期間で絞ると総額も減る', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-01-10', amount: 1000 })],
        from: new Date('2024-05-01T12:00:00.000Z'),
        now: new Date('2024-06-15T12:00:00.000Z')
      })
    );

    expect(result.events.map((e) => e.day)).toEqual(['2024-05-10', '2024-06-10']);
    expect(result.total).toBe(2000);
  });

  it('金額が解決できない契約は総額からも件数からも落ちる', () => {
    const result = aggregateSubscription(
      input({
        contracts: [
          contract({ id: 1, amount: 1000 }),
          contract({ id: 2, amount: 9.99, currency: 'USD', baseAmount: null })
        ],
        now: new Date('2024-02-15T12:00:00.000Z')
      })
    );

    expect(result.total).toBe(2000);
    expect(result.events).toHaveLength(2);
  });

  it('契約が無ければ総額 0・イベント 0 件', () => {
    const result = aggregateSubscription(input({}));

    expect(result.total).toBe(0);
    expect(result.events).toEqual([]);
  });
});

describe('aggregateSubscription - timeline（契約タイムライン）', () => {
  it('契約ごとに 1 本の帯を作り、継続中は endMonth を null にする', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ startedAt: '2024-01-10', amount: 980 })] })
    );

    expect(result.timeline).toEqual([
      {
        targetKind: 'plan',
        targetId: 1,
        name: 'プランA',
        startMonth: '2024-01',
        endMonth: null,
        amount: 980,
        cycle: 'monthly'
      }
    ]);
  });

  it('最後の日が月末なら、その月が endMonth（翌月にならない）', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ startedAt: '2024-01-10', endedAt: '2024-07-31' })] })
    );

    expect(result.timeline[0].endMonth).toBe('2024-07');
  });

  it('解約済みは最後の日の月を endMonth に入れる', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ startedAt: '2024-01-10', endedAt: '2024-03-10' })] })
    );

    expect(result.timeline[0].endMonth).toBe('2024-03');
  });

  it('プラットフォーム契約はプラットフォーム名で出す', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ planId: null, platformId: 1 })] })
    );

    expect(result.timeline[0]).toMatchObject({
      targetKind: 'platform',
      targetId: 1,
      name: 'サービスX'
    });
  });

  it('once も 1 本の帯として出す（再契約の間隔が見えるように）', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ cycle: 'once', startedAt: '2024-02-03' })] })
    );

    expect(result.timeline[0]).toMatchObject({
      cycle: 'once',
      startMonth: '2024-02',
      endMonth: null
    });
  });

  it('同じプランの再契約は別の帯として並ぶ（開始月の昇順）', () => {
    const result = aggregateSubscription(
      input({
        contracts: [
          contract({ id: 2, startedAt: '2024-05-01' }),
          contract({ id: 1, startedAt: '2023-01-01', endedAt: '2023-05-31' })
        ]
      })
    );

    expect(result.timeline.map((t) => t.startMonth)).toEqual(['2023-01', '2024-05']);
  });

  it('金額が解決できない契約は帯にも出さない', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ amount: 9.99, currency: 'USD', baseAmount: null })] })
    );

    expect(result.timeline).toEqual([]);
  });

  it('マスタに無い対象（削除済み等）は名前を出せないので帯にしない', () => {
    const result = aggregateSubscription(input({ contracts: [contract({ planId: 999 })] }));

    expect(result.timeline).toEqual([]);
  });
});

describe('aggregateSubscription - costPerHour（対象別コスパ）', () => {
  it('対象への支払総額を、その対象由来の作品の閲覧時間で割る', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-05-10', amount: 1000 })],
        now: new Date('2024-06-10T12:00:00.000Z'),
        contents: [subContent({ id: 10, subscriptionPlanId: 1 })],
        viewedMsByRootId: new Map([[10, 4 * HOUR_MS]])
      })
    );

    // 2 回課金（5/10・6/10）= 2000 円 / 4 時間
    expect(result.costPerHour).toEqual([
      {
        targetKind: 'plan',
        targetId: 1,
        name: 'プランA',
        amount: 2000,
        viewedMs: 4 * HOUR_MS,
        yenPerHour: 500
      }
    ]);
  });

  it('同じ対象の複数作品の閲覧時間を足し合わせる', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-06-10', amount: 1000 })],
        now: new Date('2024-06-10T12:00:00.000Z'),
        contents: [
          subContent({ id: 10, subscriptionPlanId: 1 }),
          subContent({ id: 11, subscriptionPlanId: 1 })
        ],
        viewedMsByRootId: new Map([
          [10, HOUR_MS],
          [11, HOUR_MS]
        ])
      })
    );

    expect(result.costPerHour[0]).toMatchObject({ viewedMs: 2 * HOUR_MS, yenPerHour: 500 });
  });

  it('プラットフォーム定額の分母はサブスク作品だけ（買った作品の閲覧を混ぜない）', () => {
    // 同じ platform で購入した作品まで分母に入れると、定額の元が取れているように見える
    const result = aggregateSubscription(
      input({
        contracts: [
          contract({ planId: null, platformId: 1, startedAt: '2024-06-10', amount: 1000 })
        ],
        now: new Date('2024-06-10T12:00:00.000Z'),
        contents: [
          subContent({ id: 10, platformId: 1, hasSubscription: true }),
          subContent({ id: 11, platformId: 1, hasSubscription: false })
        ],
        viewedMsByRootId: new Map([
          [10, HOUR_MS],
          [11, 9 * HOUR_MS]
        ])
      })
    );

    expect(result.costPerHour[0]).toMatchObject({ viewedMs: HOUR_MS, yenPerHour: 1000 });
  });

  it('サブスク情報がバリアントに付いていても本体の閲覧時間を分母にする', () => {
    // 閲覧時間は root 単位でしか持っていないので、畳まないと分母が 0 になって対象ごと消える
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-06-10', amount: 1000 })],
        now: new Date('2024-06-10T12:00:00.000Z'),
        contents: [
          subContent({ id: 10 }),
          subContent({ id: 11, parentContentId: 10, subscriptionPlanId: 1 })
        ],
        viewedMsByRootId: new Map([[10, 2 * HOUR_MS]])
      })
    );

    expect(result.costPerHour[0]).toMatchObject({ viewedMs: 2 * HOUR_MS, yenPerHour: 500 });
  });

  it('本体とバリアントが同じ対象に属していても閲覧時間を二重に数えない', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-06-10', amount: 1000 })],
        now: new Date('2024-06-10T12:00:00.000Z'),
        contents: [
          subContent({ id: 10, subscriptionPlanId: 1 }),
          subContent({ id: 11, parentContentId: 10, subscriptionPlanId: 1 })
        ],
        viewedMsByRootId: new Map([[10, 2 * HOUR_MS]])
      })
    );

    expect(result.costPerHour[0]).toMatchObject({ viewedMs: 2 * HOUR_MS });
  });

  it('閲覧 0 の対象はランキングから外す（0 除算で Infinity が 1 位に来る）', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-06-10' })],
        now: new Date('2024-06-10T12:00:00.000Z'),
        contents: [subContent({ id: 10, subscriptionPlanId: 1 })],
        viewedMsByRootId: new Map()
      })
    );

    expect(result.costPerHour).toEqual([]);
  });

  it('期間内の支払いが 0 の対象は出さない', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-01-10', endedAt: '2024-01-31' })],
        from: new Date('2024-05-01T12:00:00.000Z'),
        now: new Date('2024-06-10T12:00:00.000Z'),
        contents: [subContent({ id: 10, subscriptionPlanId: 1 })],
        viewedMsByRootId: new Map([[10, HOUR_MS]])
      })
    );

    expect(result.costPerHour).toEqual([]);
  });

  it('同じ対象への複数契約（再契約）の支払いは合算する', () => {
    const result = aggregateSubscription(
      input({
        contracts: [
          contract({ id: 1, startedAt: '2024-06-10', endedAt: '2024-06-10', amount: 300 }),
          contract({ id: 2, startedAt: '2024-06-10', amount: 700 })
        ],
        now: new Date('2024-06-10T12:00:00.000Z'),
        contents: [subContent({ id: 10, subscriptionPlanId: 1 })],
        viewedMsByRootId: new Map([[10, HOUR_MS]])
      })
    );

    expect(result.costPerHour[0]).toMatchObject({ amount: 1000, yenPerHour: 1000 });
  });

  it('円/時間の昇順（コスパが良い順）で返す', () => {
    const result = aggregateSubscription(
      input({
        contracts: [
          contract({ id: 1, planId: 1, startedAt: '2024-06-10', amount: 1000 }),
          contract({ id: 2, planId: null, platformId: 1, startedAt: '2024-06-10', amount: 100 })
        ],
        now: new Date('2024-06-10T12:00:00.000Z'),
        contents: [
          subContent({ id: 10, subscriptionPlanId: 1 }),
          subContent({ id: 20, platformId: 1, hasSubscription: true })
        ],
        viewedMsByRootId: new Map([
          [10, HOUR_MS],
          [20, HOUR_MS]
        ])
      })
    );

    expect(result.costPerHour.map((c) => c.yenPerHour)).toEqual([100, 1000]);
  });
});

describe('aggregateSubscription - dormant（放置サブスク検知）', () => {
  /** now = 2024-06-15 のちょうど 90 日前 */
  const EXACTLY_IDLE = new Date('2024-03-17T12:00:00.000Z');
  /** 同 89 日前 */
  const JUST_ACTIVE = new Date('2024-03-18T12:00:00.000Z');

  it('作品が 1 件も無い契約は放置として出す', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ startedAt: '2024-01-10', amount: 980 })] })
    );

    expect(result.dormant).toEqual([
      {
        targetKind: 'plan',
        targetId: 1,
        name: 'プランA',
        monthlyAmount: 980,
        monthsActive: 5,
        totalPaid: 5880,
        lastAcquiredAt: null,
        lastViewedAt: null
      }
    ]);
  });

  it('しきい値ちょうどの日数だけ活動が無ければ放置とみなす', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-01-10' })],
        contents: [subContent({ id: 10, subscriptionPlanId: 1 })],
        lastViewedAtByRootId: new Map([[10, EXACTLY_IDLE]]),
        idleDays: 90
      })
    );

    expect(result.dormant).toHaveLength(1);
    expect(result.dormant[0].lastViewedAt).toBe('2024-03-17');
  });

  it('しきい値に 1 日足りなければ放置にしない', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-01-10' })],
        contents: [subContent({ id: 10, subscriptionPlanId: 1 })],
        lastViewedAtByRootId: new Map([[10, JUST_ACTIVE]]),
        idleDays: 90
      })
    );

    expect(result.dormant).toEqual([]);
  });

  it('閲覧が無くても新規取得が続いていれば放置にしない', () => {
    // 「積んでいるだけ」でも支払いの理由にはなっている
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-01-10' })],
        contents: [subContent({ id: 10, subscriptionPlanId: 1 })],
        lastAcquiredAtByContentId: new Map([[10, JUST_ACTIVE]]),
        idleDays: 90
      })
    );

    expect(result.dormant).toEqual([]);
  });

  it('取得も閲覧も古ければ放置とみなし、両方の最終日を返す', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-01-10' })],
        contents: [subContent({ id: 10, subscriptionPlanId: 1 })],
        lastAcquiredAtByContentId: new Map([[10, new Date('2024-02-01T12:00:00.000Z')]]),
        lastViewedAtByRootId: new Map([[10, new Date('2024-02-20T12:00:00.000Z')]]),
        idleDays: 90
      })
    );

    expect(result.dormant[0]).toMatchObject({
      lastAcquiredAt: '2024-02-01',
      lastViewedAt: '2024-02-20'
    });
  });

  it('契約自体がしきい値より新しければ出さない（様子見の猶予）', () => {
    // 入ったばかりの契約を「放置」と言われても解約判断の材料にならない
    const result = aggregateSubscription(
      input({ contracts: [contract({ startedAt: '2024-05-01' })], idleDays: 90 })
    );

    expect(result.dormant).toEqual([]);
  });

  it('解約済みの契約は出さない（もう払っていない）', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ startedAt: '2024-01-10', endedAt: '2024-03-31' })] })
    );

    expect(result.dormant).toEqual([]);
  });

  it('once は継続的な支払いではないので出さない', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ startedAt: '2024-01-10', cycle: 'once' })] })
    );

    expect(result.dormant).toEqual([]);
  });

  it('yearly の月額は 1/12 で出す', () => {
    const result = aggregateSubscription(
      input({ contracts: [contract({ startedAt: '2023-01-10', cycle: 'yearly', amount: 12000 })] })
    );

    expect(result.dormant[0]).toMatchObject({ monthlyAmount: 1000, totalPaid: 24000 });
  });

  it('月額の降順で並べる（解約の効果が大きい順）', () => {
    const result = aggregateSubscription(
      input({
        contracts: [
          contract({ id: 1, planId: 1, startedAt: '2024-01-10', amount: 500 }),
          contract({ id: 2, planId: null, platformId: 1, startedAt: '2024-01-10', amount: 1500 })
        ]
      })
    );

    expect(result.dormant.map((d) => d.name)).toEqual(['サービスX', 'プランA']);
  });

  it('期間で絞っても放置検知は変わらない（現在の状態を示す指標のため）', () => {
    const result = aggregateSubscription(
      input({
        contracts: [contract({ startedAt: '2024-01-10', amount: 980 })],
        from: new Date('2024-06-01T12:00:00.000Z'),
        to: new Date('2024-06-30T12:00:00.000Z')
      })
    );

    // totalPaid は「これまでに払った総額」なので期間で切らない
    expect(result.dormant[0]).toMatchObject({ totalPaid: 5880, monthsActive: 5 });
  });
});
