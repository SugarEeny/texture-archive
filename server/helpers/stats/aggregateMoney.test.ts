// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { JST_OFFSET_MINUTES } from './dayBoundary';
import {
  aggregateMoney,
  type AggregateMoneyInput,
  type MoneyContentRow,
  type MoneyPriceRow,
  type MoneySubscriptionInput
} from './aggregateMoney';

const HOUR_MS = 3_600_000;

function price(over: Partial<MoneyPriceRow> & { contentId: number }): MoneyPriceRow {
  return {
    priceType: 'paid',
    price: 1000,
    currency: 'JPY',
    baseAmount: null,
    baseCurrency: 'JPY',
    acquiredAt: new Date('2024-04-10T00:00:00Z'),
    ...over
  };
}

function content(over: Partial<MoneyContentRow> & { id: number }): MoneyContentRow {
  return {
    title: `作品${over.id}`,
    parentContentId: null,
    deletedAt: null,
    publisherId: null,
    creatorIds: [],
    platformId: null,
    subscriptionPlanId: null,
    hasSubscription: false,
    ...over
  };
}

function input(over: Partial<AggregateMoneyInput>): AggregateMoneyInput {
  return {
    priceRows: [],
    contents: [],
    visibleIds: null,
    viewedRootIds: new Set(),
    viewedMsByRootId: new Map(),
    publishers: [],
    creators: [],
    dayOptions: { tzOffsetMinutes: JST_OFFSET_MINUTES, boundaryHour: 4 },
    subscription: null,
    ...over
  };
}

/** サブスク集計を有効にした入力。既定は契約 1 本（プラン 1・月額 980・継続中） */
function withSubscription(
  over: Partial<AggregateMoneyInput> = {},
  subOver: Partial<MoneySubscriptionInput> = {}
): AggregateMoneyInput {
  return input({
    ...over,
    subscription: {
      contracts: [
        {
          id: 1,
          planId: 1,
          platformId: null,
          startedAt: '2024-04-10',
          endedAt: null,
          cycle: 'monthly',
          amount: 980,
          currency: 'JPY',
          baseAmount: null,
          baseCurrency: 'JPY'
        }
      ],
      plans: [{ id: 1, name: 'プランA' }],
      platforms: [],
      lastViewedAtByRootId: new Map(),
      lastAcquiredAtByContentId: new Map(),
      idleDays: 90,
      from: new Date('1970-01-01T00:00:00.000Z'),
      to: new Date('9999-12-31T00:00:00.000Z'),
      now: new Date('2024-06-15T12:00:00.000Z'),
      ...subOver
    }
  });
}

/** 購入だけがある月（サブスクの内訳は 0）。既存ケースの期待値を読みやすく保つため */
function purchaseMonth(month: string, amount: number, count: number) {
  return {
    month,
    amount,
    count,
    purchaseAmount: amount,
    subscriptionAmount: 0,
    subscriptionCount: 0
  };
}

describe('aggregateMoney - 支出の推移', () => {
  it('paid を月バケットへ畳み、支出の無い月も 0 で埋める', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2 }), content({ id: 3 })],
        priceRows: [
          price({ contentId: 1, price: 1000, acquiredAt: new Date('2024-01-10T00:00:00Z') }),
          price({ contentId: 2, price: 500, acquiredAt: new Date('2024-01-20T00:00:00Z') }),
          price({ contentId: 3, price: 300, acquiredAt: new Date('2024-03-05T00:00:00Z') })
        ]
      })
    );

    expect(result.monthly).toEqual([
      purchaseMonth('2024-01', 1500, 2),
      purchaseMonth('2024-02', 0, 0),
      purchaseMonth('2024-03', 300, 1)
    ]);
    expect(result.paidTotal).toBe(1800);
  });

  it('定価（list）は支出に含めない', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 })],
        priceRows: [
          price({ contentId: 1, priceType: 'list', price: 2000 }),
          price({ contentId: 1, priceType: 'paid', price: 800 })
        ]
      })
    );

    expect(result.paidTotal).toBe(800);
    expect(result.monthly).toEqual([purchaseMonth('2024-04', 800, 1)]);
  });

  it('日の境界設定に従って月をまたぐ', () => {
    // 2024-03-01 00:30 JST。境界 4 時より前なので集計上は 2 月の支出
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 })],
        priceRows: [
          price({ contentId: 1, price: 700, acquiredAt: new Date('2024-02-29T15:30:00Z') })
        ]
      })
    );

    expect(result.monthly).toEqual([purchaseMonth('2024-02', 700, 1)]);
  });

  it('金額が確定しないレコードは金額にも件数にも入れない', () => {
    // 0 として足すと平均単価が壊れるため、件数からも落とす
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2 })],
        priceRows: [
          price({ contentId: 1, price: null }),
          price({ contentId: 2, price: 9.99, currency: 'USD' }),
          price({ contentId: 2, price: 800 })
        ]
      })
    );

    expect(result.monthly).toEqual([purchaseMonth('2024-04', 800, 1)]);
    expect(result.paidTotal).toBe(800);
  });
});

describe('aggregateMoney - サブスクの合流', () => {
  it('購入とサブスクを同じ月バケットへ重ね、合計と内訳を両方返す', () => {
    const result = aggregateMoney(
      withSubscription({
        contents: [content({ id: 1 })],
        priceRows: [
          price({ contentId: 1, price: 1000, acquiredAt: new Date('2024-04-20T00:00:00Z') })
        ]
      })
    );

    expect(result.monthly[0]).toEqual({
      month: '2024-04',
      amount: 1980,
      count: 1,
      purchaseAmount: 1000,
      subscriptionAmount: 980,
      subscriptionCount: 1
    });
  });

  it('paidTotal は購入のみの意味を変えず、総額は grandTotal で返す', () => {
    // 既存タイル「購入額」が生き続けるように paidTotal の意味は動かさない
    const result = aggregateMoney(
      withSubscription({
        contents: [content({ id: 1 })],
        priceRows: [
          price({ contentId: 1, price: 1000, acquiredAt: new Date('2024-04-20T00:00:00Z') })
        ]
      })
    );

    expect(result.paidTotal).toBe(1000);
    // 2024-04-10 から 2024-06-10 まで 3 回課金
    expect(result.subscriptionTotal).toBe(2940);
    expect(result.grandTotal).toBe(3940);
  });

  it('サブスクの課金は作品の件数（count）に混ぜない', () => {
    const result = aggregateMoney(withSubscription());

    expect(result.monthly.every((m) => m.count === 0)).toBe(true);
    expect(result.monthly[0].subscriptionCount).toBe(1);
  });

  it('年次は月次の畳み込みと一致する', () => {
    const result = aggregateMoney(
      withSubscription({
        contents: [content({ id: 1 })],
        priceRows: [
          price({ contentId: 1, price: 1000, acquiredAt: new Date('2024-04-20T00:00:00Z') })
        ]
      })
    );

    const total = result.monthly.reduce((sum, m) => sum + m.amount, 0);
    expect(result.yearly).toEqual([
      {
        year: '2024',
        amount: total,
        count: 1,
        purchaseAmount: 1000,
        subscriptionAmount: 2940,
        subscriptionCount: 3
      }
    ]);
  });

  it('サブスクだけでも月次と総額が立つ（購入 0 の蔵書）', () => {
    const result = aggregateMoney(withSubscription());

    expect(result.paidTotal).toBe(0);
    expect(result.grandTotal).toBe(2940);
    expect(result.monthly.map((m) => m.month)).toEqual(['2024-04', '2024-05', '2024-06']);
  });

  it('サブスクの指標をそのまま同梱する', () => {
    const result = aggregateMoney(withSubscription());

    expect(result.subscription?.running).toEqual({
      monthlyAmount: 980,
      yearlyAmount: 11760,
      activeCount: 1
    });
    expect(result.subscription?.timeline).toHaveLength(1);
  });

  it('契約が無ければ従来どおり購入だけの集計になる', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 })],
        priceRows: [price({ contentId: 1, price: 800 })]
      })
    );

    expect(result.subscriptionTotal).toBe(0);
    expect(result.grandTotal).toBe(800);
    expect(result.subscription).toBeNull();
    expect(result.monthly).toEqual([purchaseMonth('2024-04', 800, 1)]);
  });

  it('サブスクは積読金額に混ざらない（作品に紐づく支出ではないため）', () => {
    const result = aggregateMoney(withSubscription());

    expect(result.unread).toEqual({ amount: 0, count: 0, totalAmount: 0, totalCount: 0 });
  });
});

describe('aggregateMoney - セール節約額', () => {
  it('同一作品の定価と実支払の差分を累計し、平均割引率を出す', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2 })],
        priceRows: [
          price({ contentId: 1, priceType: 'list', price: 2000 }),
          price({ contentId: 1, priceType: 'paid', price: 1000 }),
          price({ contentId: 2, priceType: 'list', price: 1000 }),
          price({ contentId: 2, priceType: 'paid', price: 800 })
        ]
      })
    );

    expect(result.savings).toEqual({
      listTotal: 3000,
      paidTotal: 1800,
      savedTotal: 1200,
      averageDiscountRate: 0.4,
      contentCount: 2
    });
  });

  it('定価が記録されていない作品は節約額の対象にしない', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2 })],
        priceRows: [
          price({ contentId: 1, priceType: 'list', price: 2000 }),
          price({ contentId: 1, priceType: 'paid', price: 1500 }),
          price({ contentId: 2, priceType: 'paid', price: 3000 })
        ]
      })
    );

    // 割引率の分母に定価不明の 3000 円が混ざらない
    expect(result.savings).toEqual({
      listTotal: 2000,
      paidTotal: 1500,
      savedTotal: 500,
      averageDiscountRate: 0.25,
      contentCount: 1
    });
  });

  it('同じ priceType が複数あるときは取得日が最新の1件だけを使う', () => {
    // 定価を記録し直した作品を二重計上しない
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 })],
        priceRows: [
          price({
            contentId: 1,
            priceType: 'list',
            price: 2000,
            acquiredAt: new Date('2024-01-01T00:00:00Z')
          }),
          price({
            contentId: 1,
            priceType: 'list',
            price: 1500,
            acquiredAt: new Date('2024-02-01T00:00:00Z')
          }),
          price({
            contentId: 1,
            priceType: 'paid',
            price: 1000,
            acquiredAt: new Date('2024-02-01T00:00:00Z')
          })
        ]
      })
    );

    expect(result.savings.listTotal).toBe(1500);
    expect(result.savings.savedTotal).toBe(500);
  });

  it('比較できる作品が無ければ割引率は 0（0除算にしない）', () => {
    const result = aggregateMoney(input({}));
    expect(result.savings.averageDiscountRate).toBe(0);
  });
});

describe('aggregateMoney - 積読金額', () => {
  it('一度も閲覧されていない作品の取得価格を合計する', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2 }), content({ id: 3 })],
        priceRows: [
          price({ contentId: 1, price: 1000 }),
          price({ contentId: 2, price: 2000 }),
          price({ contentId: 3, price: 3000 })
        ],
        viewedRootIds: new Set([2])
      })
    );

    expect(result.unread).toEqual({ amount: 4000, count: 2, totalAmount: 6000, totalCount: 3 });
  });

  it('閲覧時間 0 でもセッションが有れば積読とみなさない', () => {
    // 「開いたが読まなかった」はコスパ算出からは外すが、積読ではない
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 })],
        priceRows: [price({ contentId: 1, price: 1000 })],
        viewedRootIds: new Set([1]),
        viewedMsByRootId: new Map([[1, 0]])
      })
    );

    expect(result.unread.amount).toBe(0);
    expect(result.unread.count).toBe(0);
  });

  it('ゴミ箱の作品は積読に含めない（支出合計には残す）', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2, deletedAt: new Date() })],
        priceRows: [price({ contentId: 1, price: 1000 }), price({ contentId: 2, price: 5000 })]
      })
    );

    expect(result.unread).toEqual({ amount: 1000, count: 1, totalAmount: 1000, totalCount: 1 });
    expect(result.paidTotal).toBe(6000);
  });

  it('バリアントに付いた価格は本体に畳んで 1 作品として数える', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2, parentContentId: 1 })],
        priceRows: [price({ contentId: 1, price: 1000 }), price({ contentId: 2, price: 200 })]
      })
    );

    expect(result.unread).toEqual({ amount: 1200, count: 1, totalAmount: 1200, totalCount: 1 });
  });
});

describe('aggregateMoney - 円/時間コスパ', () => {
  it('閲覧時間あたりの金額を出し、コスパが良い順に並べる', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2 })],
        priceRows: [price({ contentId: 1, price: 1000 }), price({ contentId: 2, price: 600 })],
        viewedRootIds: new Set([1, 2]),
        viewedMsByRootId: new Map([
          [1, 2 * HOUR_MS],
          [2, HOUR_MS]
        ])
      })
    );

    expect(result.costPerHour).toEqual([
      { contentId: 1, title: '作品1', amount: 1000, viewedMs: 2 * HOUR_MS, yenPerHour: 500 },
      { contentId: 2, title: '作品2', amount: 600, viewedMs: HOUR_MS, yenPerHour: 600 }
    ]);
  });

  it('閲覧時間 0 の作品はランキングから外す（Infinity が 1 位に並ぶため）', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2 })],
        priceRows: [price({ contentId: 1, price: 1000 }), price({ contentId: 2, price: 600 })],
        viewedRootIds: new Set([1, 2]),
        viewedMsByRootId: new Map([
          [1, HOUR_MS],
          [2, 0]
        ])
      })
    );

    expect(result.costPerHour.map((c) => c.contentId)).toEqual([1]);
  });

  it('価格が記録されていない作品はランキングに出さない', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 })],
        priceRows: [],
        viewedRootIds: new Set([1]),
        viewedMsByRootId: new Map([[1, HOUR_MS]])
      })
    );

    expect(result.costPerHour).toEqual([]);
  });

  it('視聴制限で見えない作品は一覧から外すが支出合計には残す', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2 })],
        priceRows: [price({ contentId: 1, price: 1000 }), price({ contentId: 2, price: 6000 })],
        visibleIds: new Set([1]),
        viewedRootIds: new Set([1, 2]),
        viewedMsByRootId: new Map([
          [1, HOUR_MS],
          [2, HOUR_MS]
        ])
      })
    );

    expect(result.costPerHour.map((c) => c.contentId)).toEqual([1]);
    expect(result.paidTotal).toBe(7000);
  });

  it('ゴミ箱の作品はタイトルを伴う出力から除外する', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1, deletedAt: new Date() })],
        priceRows: [price({ contentId: 1, price: 1000 })],
        viewedRootIds: new Set([1]),
        viewedMsByRootId: new Map([[1, HOUR_MS]])
      })
    );

    expect(result.costPerHour).toEqual([]);
  });

  it('バリアントを本体に畳んでから順位を付ける', () => {
    // 子は価格 0 で登録されがちなので、root へ畳まないと必ず子が 1 位になる
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1 }), content({ id: 2, parentContentId: 1 })],
        priceRows: [price({ contentId: 1, price: 1200 }), price({ contentId: 2, price: 0 })],
        viewedRootIds: new Set([1]),
        viewedMsByRootId: new Map([[1, HOUR_MS]])
      })
    );

    expect(result.costPerHour).toEqual([
      { contentId: 1, title: '作品1', amount: 1200, viewedMs: HOUR_MS, yenPerHour: 1200 }
    ]);
  });
});

describe('aggregateMoney - 支出シェア', () => {
  it('出版社別に降順で返し、支出 0 の出版社も欠落させない', () => {
    const result = aggregateMoney(
      input({
        contents: [
          content({ id: 1, publisherId: 1 }),
          content({ id: 2, publisherId: 2 }),
          content({ id: 3, publisherId: 1 })
        ],
        priceRows: [
          price({ contentId: 1, price: 1000 }),
          price({ contentId: 2, price: 3000 }),
          price({ contentId: 3, price: 500 })
        ],
        publishers: [
          { id: 1, name: 'A社' },
          { id: 2, name: 'B社' },
          { id: 3, name: 'C社' }
        ]
      })
    );

    expect(result.publisherShare).toEqual([
      { id: 2, name: 'B社', amount: 3000, count: 1 },
      { id: 1, name: 'A社', amount: 1500, count: 2 },
      { id: 3, name: 'C社', amount: 0, count: 0 }
    ]);
  });

  it('ゴミ箱の作品も支出シェアには含める（実際に払った金額のため）', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1, publisherId: 1, deletedAt: new Date() })],
        priceRows: [price({ contentId: 1, price: 1000 })],
        publishers: [{ id: 1, name: 'A社' }]
      })
    );

    expect(result.publisherShare).toEqual([{ id: 1, name: 'A社', amount: 1000, count: 1 }]);
  });

  it('作家別も降順で返し、複数作家の作品は各作家に満額を計上する', () => {
    const result = aggregateMoney(
      input({
        contents: [content({ id: 1, creatorIds: [1, 2] }), content({ id: 2, creatorIds: [2] })],
        priceRows: [price({ contentId: 1, price: 1000 }), price({ contentId: 2, price: 400 })],
        creators: [
          { id: 1, name: '作家甲' },
          { id: 2, name: '作家乙' },
          { id: 3, name: '作家丙' }
        ]
      })
    );

    expect(result.creatorShare).toEqual([
      { id: 2, name: '作家乙', amount: 1400, count: 2 },
      { id: 1, name: '作家甲', amount: 1000, count: 1 },
      { id: 3, name: '作家丙', amount: 0, count: 0 }
    ]);
    // 満額計上なのでシェアの合計は実支出と一致しない
    expect(result.paidTotal).toBe(1400);
  });

  it('バリアントの支出は本体の出版社に付け替える', () => {
    const result = aggregateMoney(
      input({
        contents: [
          content({ id: 1, publisherId: 1 }),
          content({ id: 2, parentContentId: 1, publisherId: null })
        ],
        priceRows: [price({ contentId: 2, price: 900 })],
        publishers: [{ id: 1, name: 'A社' }]
      })
    );

    expect(result.publisherShare).toEqual([{ id: 1, name: 'A社', amount: 900, count: 1 }]);
  });
});

describe('aggregateMoney - 空入力', () => {
  it('入力が空でもキーを欠落させない', () => {
    expect(aggregateMoney(input({}))).toEqual({
      paidTotal: 0,
      subscriptionTotal: 0,
      grandTotal: 0,
      monthly: [],
      yearly: [],
      subscription: null,
      savings: {
        listTotal: 0,
        paidTotal: 0,
        savedTotal: 0,
        averageDiscountRate: 0,
        contentCount: 0
      },
      unread: { amount: 0, count: 0, totalAmount: 0, totalCount: 0 },
      costPerHour: [],
      publisherShare: [],
      creatorShare: []
    });
  });
});
