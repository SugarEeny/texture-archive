import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resetRechartsForTest } from '../../../utils/chartClient';
import { MoneySpendingChart } from './MoneySpendingChart';
import type { StatsMonthlySpending, StatsYearlySpending } from '../../../services/api';

/**
 * 月次行を組む。`amount` は**購入 + サブスクの合計**なので、フィクスチャ側でも
 * 必ず 2 系列から導く（内訳と合計が食い違うデータでテストを固定しない）。
 */
const month = (
  monthKey: string,
  purchaseAmount: number,
  count: number,
  subscriptionAmount = 0,
  subscriptionCount = 0
): StatsMonthlySpending => ({
  month: monthKey,
  amount: purchaseAmount + subscriptionAmount,
  count,
  purchaseAmount,
  subscriptionAmount,
  subscriptionCount
});

const months: StatsMonthlySpending[] = [
  month('2026-07', 3000, 2, 980, 1),
  month('2026-08', 5000, 3, 980, 1)
];

const years: StatsYearlySpending[] = [
  {
    year: '2026',
    amount: 9960,
    count: 5,
    purchaseAmount: 8000,
    subscriptionAmount: 1960,
    subscriptionCount: 2
  }
];

const renderChart = (over: Partial<Parameters<typeof MoneySpendingChart>[0]> = {}) =>
  render(
    <MoneySpendingChart
      monthly={months}
      yearly={years}
      axis='month'
      onAxisChange={() => undefined}
      {...over}
    />
  );

// chartClient はモジュールレベルで Promise をキャッシュするので毎回捨てる
beforeEach(() => {
  resetRechartsForTest();
});

describe('MoneySpendingChart', () => {
  it('見出しと期間の合計を出す', () => {
    renderChart();

    expect(screen.getByText('支出の推移')).toBeInTheDocument();
    expect(screen.getByText('¥9,960')).toBeInTheDocument();
  });

  it('高さ固定の枠に描く（recharts は遅れて届く）', () => {
    renderChart();

    expect(screen.getByTestId('chart-frame')).toBeInTheDocument();
    expect(screen.getByTestId('chart-frame-placeholder')).toBeInTheDocument();
  });

  it('recharts が届いたらグラフに差し替わる', async () => {
    renderChart();

    await waitFor(() =>
      expect(screen.queryByTestId('chart-frame-placeholder')).not.toBeInTheDocument()
    );
  });

  it('0 件なら空のグラフを出さない', () => {
    const { container } = renderChart({ monthly: [], yearly: [] });

    expect(container).toBeEmptyDOMElement();
  });

  it('全ての月が 0 円なら空のグラフを出さない', () => {
    const { container } = renderChart({ monthly: [month('2026-08', 0, 0)], yearly: [] });

    expect(container).toBeEmptyDOMElement();
  });

  it('月と年を切り替えるトグルを出す', () => {
    renderChart();

    expect(screen.getByRole('button', { name: '月' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '年' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('別の粒度を押すと切り替えを親へ通知する', async () => {
    const onAxisChange = vi.fn();
    renderChart({ onAxisChange });

    await userEvent.click(screen.getByRole('button', { name: '年' }));

    expect(onAxisChange).toHaveBeenCalledWith('year');
  });

  it('選択中の粒度を押しても通知しない', async () => {
    // 同じレスポンスを見せ直すだけなので、親の state を無駄に触らない（PeriodSelector と同じ流儀）
    const onAxisChange = vi.fn();
    renderChart({ onAxisChange });

    await userEvent.click(screen.getByRole('button', { name: '月' }));

    expect(onAxisChange).not.toHaveBeenCalled();
  });
});
