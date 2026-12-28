import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SubscriptionRunningCost } from './SubscriptionRunningCost';
import type { StatsSubscriptionRunning } from '../../../services/api';

const running = (over: Partial<StatsSubscriptionRunning> = {}): StatsSubscriptionRunning => ({
  monthlyAmount: 2980,
  // 単純な 12 倍（35,760）とは別の値にして、表示側で掛け直していないことを固定する
  yearlyAmount: 35000,
  activeCount: 3,
  ...over
});

describe('SubscriptionRunningCost', () => {
  it('月あたり・年換算・継続中の件数を並べる', () => {
    render(<SubscriptionRunningCost running={running()} />);

    expect(screen.getByText('¥2,980')).toBeInTheDocument();
    expect(screen.getByText('¥35,000')).toBeInTheDocument();
    expect(screen.getByText('3件')).toBeInTheDocument();
  });

  it('年換算はサーバーの値をそのまま出す（自前で 12 倍しない）', () => {
    render(<SubscriptionRunningCost running={running()} />);

    expect(screen.queryByText('¥35,760')).not.toBeInTheDocument();
  });

  /**
   * この節だけが「過去にいくら払ったか」ではなく「これから毎月いくら出ていくか」を出す。
   * 支出タイルと同じ画面に並ぶので、取り違えられると解約判断がまるごと狂う。
   */
  it('過去の集計ではなく今後の固定費だと分かる説明を添える', () => {
    render(<SubscriptionRunningCost running={running()} />);

    expect(screen.getByText(/今後/)).toBeInTheDocument();
  });

  it('年額の契約を月へ均した端数は丸めて出す', () => {
    render(<SubscriptionRunningCost running={running({ monthlyAmount: 1000.4 })} />);

    expect(screen.getByText('¥1,000')).toBeInTheDocument();
  });

  it('継続中の契約が無ければ節ごと描画しない', () => {
    // 解約済みしか無い蔵書で ¥0 のタイルだけが並ぶのを避ける（積読メーターと同じ流儀）
    const { container } = render(
      <SubscriptionRunningCost
        running={running({ monthlyAmount: 0, yearlyAmount: 0, activeCount: 0 })}
      />
    );

    expect(container).toBeEmptyDOMElement();
  });
});
