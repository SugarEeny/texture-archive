// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  addMonth,
  addSpending,
  buildMonthly,
  buildMonthlySpending,
  buildYearly,
  emptySpending,
  monthIndex,
  monthKey,
  MAX_FILLED_MONTHS,
  type MonthlyBucket,
  type SpendingBreakdown
} from './moneySeries';

function bucketsOf(entries: [string, number][]): Map<string, MonthlyBucket> {
  const acc = new Map<string, MonthlyBucket>();
  for (const [month, amount] of entries) addMonth(acc, month, amount);
  return acc;
}

describe('monthIndex / monthKey', () => {
  it('`YYYY-MM` と連番を往復する', () => {
    expect(monthKey(monthIndex('2024-01'))).toBe('2024-01');
    expect(monthKey(monthIndex('1999-12'))).toBe('1999-12');
  });

  it('隣り合う月の連番は 1 だけ違い、年をまたいでも連続する', () => {
    expect(monthIndex('2024-02') - monthIndex('2024-01')).toBe(1);
    expect(monthIndex('2025-01') - monthIndex('2024-12')).toBe(1);
  });
});

describe('buildMonthly', () => {
  it('観測された最初と最後の月の間を 0 で埋める', () => {
    // 支出の無い月を落とすと折れ線が隣の月と直結して「その月も買った」ように見える
    const acc = bucketsOf([
      ['2024-01', 1000],
      ['2024-01', 500],
      ['2024-03', 300]
    ]);

    expect(buildMonthly(acc)).toEqual([
      { month: '2024-01', amount: 1500, count: 2 },
      { month: '2024-02', amount: 0, count: 0 },
      { month: '2024-03', amount: 300, count: 1 }
    ]);
  });

  it('観測が 1 月だけならその月のみ返す', () => {
    expect(buildMonthly(bucketsOf([['2024-04', 800]]))).toEqual([
      { month: '2024-04', amount: 800, count: 1 }
    ]);
  });

  it('観測が無ければ空配列（先頭・末尾を取ろうとして落ちない）', () => {
    expect(buildMonthly(new Map())).toEqual([]);
  });

  it('穴埋めの上限を超える間隔なら観測された月だけを返す', () => {
    // 取得日の打ち間違い（西暦 9999 等）1 件で数万要素の配列を返さないための保険
    const acc = bucketsOf([
      ['2024-01', 1000],
      ['9999-12', 1]
    ]);

    expect(buildMonthly(acc)).toEqual([
      { month: '2024-01', amount: 1000, count: 1 },
      { month: '9999-12', amount: 1, count: 1 }
    ]);
  });

  it('上限ちょうどの間隔までは穴を埋める', () => {
    const last = monthKey(monthIndex('2024-01') + MAX_FILLED_MONTHS - 1);
    const acc = bucketsOf([
      ['2024-01', 1000],
      [last, 1]
    ]);

    expect(buildMonthly(acc)).toHaveLength(MAX_FILLED_MONTHS);
  });
});

describe('addSpending', () => {
  it('購入は合計・購入額・件数へ足す', () => {
    const acc = new Map<string, SpendingBreakdown>();
    addSpending(acc, '2024-01', 'purchase', 1000);
    addSpending(acc, '2024-01', 'purchase', 500);

    expect(acc.get('2024-01')).toEqual({
      amount: 1500,
      count: 2,
      purchaseAmount: 1500,
      subscriptionAmount: 0,
      subscriptionCount: 0
    });
  });

  it('サブスクは合計・サブスク額・課金件数へ足し、作品の件数は増やさない', () => {
    // count は「何作品買ったか」の意味を保つ。課金イベントは作品ではない
    const acc = new Map<string, SpendingBreakdown>();
    addSpending(acc, '2024-01', 'subscription', 980);

    expect(acc.get('2024-01')).toEqual({
      amount: 980,
      count: 0,
      purchaseAmount: 0,
      subscriptionAmount: 980,
      subscriptionCount: 1
    });
  });

  it('同じ月に両系列が入ると合計は内訳の和になる', () => {
    const acc = new Map<string, SpendingBreakdown>();
    addSpending(acc, '2024-01', 'purchase', 1200);
    addSpending(acc, '2024-01', 'subscription', 980);

    const bucket = acc.get('2024-01') as SpendingBreakdown;
    expect(bucket.amount).toBe(bucket.purchaseAmount + bucket.subscriptionAmount);
    expect(bucket.amount).toBe(2180);
  });
});

describe('buildMonthlySpending', () => {
  it('2 系列でも観測された月の間を 0 で埋める', () => {
    const acc = new Map<string, SpendingBreakdown>();
    addSpending(acc, '2024-01', 'purchase', 1000);
    addSpending(acc, '2024-03', 'subscription', 980);

    expect(buildMonthlySpending(acc)).toEqual([
      {
        month: '2024-01',
        amount: 1000,
        count: 1,
        purchaseAmount: 1000,
        subscriptionAmount: 0,
        subscriptionCount: 0
      },
      { month: '2024-02', ...emptySpending() },
      {
        month: '2024-03',
        amount: 980,
        count: 0,
        purchaseAmount: 0,
        subscriptionAmount: 980,
        subscriptionCount: 1
      }
    ]);
  });

  it('観測が無ければ空配列', () => {
    expect(buildMonthlySpending(new Map())).toEqual([]);
  });
});

describe('buildYearly', () => {
  it('年次は月次の畳み込みと全フィールドで厳密に一致する', () => {
    // toStatYear(x) === toStatMonth(x).slice(0, 4) が恒等なので年次は月次から厳密に求まる。
    // 年を別途集計し直すと同じ判断が 2 箇所に増えて食い違う
    const acc = new Map<string, SpendingBreakdown>();
    addSpending(acc, '2024-01', 'purchase', 1000);
    addSpending(acc, '2024-01', 'subscription', 980);
    addSpending(acc, '2024-12', 'purchase', 500);
    addSpending(acc, '2025-02', 'subscription', 1980);
    const monthly = buildMonthlySpending(acc);

    expect(buildYearly(monthly)).toEqual([
      {
        year: '2024',
        amount: 2480,
        count: 2,
        purchaseAmount: 1500,
        subscriptionAmount: 980,
        subscriptionCount: 1
      },
      {
        year: '2025',
        amount: 1980,
        count: 0,
        purchaseAmount: 0,
        subscriptionAmount: 1980,
        subscriptionCount: 1
      }
    ]);
  });

  it('年の合計は同じ年の月次の合計に一致する（穴埋めの 0 月を含めても変わらない）', () => {
    const acc = new Map<string, SpendingBreakdown>();
    addSpending(acc, '2024-03', 'purchase', 777);
    addSpending(acc, '2024-09', 'subscription', 333);
    const monthly = buildMonthlySpending(acc);

    // 独立に足し直した値と突き合わせる（実装と同じ手順で期待値を作らない）
    const total = monthly.reduce((sum, m) => sum + m.amount, 0);
    expect(buildYearly(monthly)).toEqual([
      {
        year: '2024',
        amount: total,
        count: 1,
        purchaseAmount: 777,
        subscriptionAmount: 333,
        subscriptionCount: 1
      }
    ]);
  });

  it('年キーは昇順で返す', () => {
    const acc = new Map<string, SpendingBreakdown>();
    addSpending(acc, '2023-05', 'purchase', 100);
    addSpending(acc, '2025-05', 'purchase', 100);

    expect(buildYearly(buildMonthlySpending(acc)).map((y) => y.year)).toEqual([
      '2023',
      '2024',
      '2025'
    ]);
  });

  it('月次が空なら年次も空', () => {
    expect(buildYearly([])).toEqual([]);
  });
});
