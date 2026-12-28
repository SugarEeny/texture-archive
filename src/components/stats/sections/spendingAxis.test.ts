import { describe, it, expect } from 'vitest';
import { SPENDING_AXIS_OPTIONS, resolveSpendingAxis } from './spendingAxis';
import type { StatsMonthlySpending, StatsYearlySpending } from '../../../services/api';

const months: StatsMonthlySpending[] = [
  {
    month: '2026-08',
    amount: 5980,
    count: 3,
    purchaseAmount: 5000,
    subscriptionAmount: 980,
    subscriptionCount: 1
  }
];

const years: StatsYearlySpending[] = [
  {
    year: '2026',
    amount: 5980,
    count: 3,
    purchaseAmount: 5000,
    subscriptionAmount: 980,
    subscriptionCount: 1
  }
];

describe('resolveSpendingAxis', () => {
  it('月軸は月次の行と月キーの整形を選ぶ', () => {
    const resolved = resolveSpendingAxis('month', months, years);

    expect(resolved.rows).toBe(months);
    expect(resolved.dataKey).toBe('month');
    expect(resolved.formatAxis('2026-08')).toBe('26/08');
    expect(resolved.formatLabel('2026-08')).toBe('2026年8月');
  });

  it('年軸は年次の行と年キーの整形を選ぶ', () => {
    // 年次は同じレスポンスに同梱されている（月次の畳み込み）ので取り直さない
    const resolved = resolveSpendingAxis('year', months, years);

    expect(resolved.rows).toBe(years);
    expect(resolved.dataKey).toBe('year');
    expect(resolved.formatAxis('2026')).toBe('2026');
    expect(resolved.formatLabel('2026')).toBe('2026年');
  });

  /**
   * 行だけ年次で軸ラベルは月次のまま、という取り違えを型では防げないので機械で固定する
   * （月キーを `formatYearLabel` に渡すと `2026-08年` になる）。
   */
  it('行の種別と dataKey と整形関数が必ず揃って切り替わる', () => {
    for (const option of SPENDING_AXIS_OPTIONS) {
      const resolved = resolveSpendingAxis(option.id, months, years);

      expect(resolved.dataKey).toBe(option.id);
      expect(resolved.rows[0]).toHaveProperty(option.id);
    }
  });

  it('選べる粒度は月と年の 2 つ', () => {
    expect(SPENDING_AXIS_OPTIONS.map((option) => option.id)).toEqual(['month', 'year']);
  });
});
