import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MoneyUnreadMeter } from './MoneyUnreadMeter';
import type { StatsUnread } from '../../../services/api';

const unread = (over: Partial<StatsUnread> = {}): StatsUnread => ({
  amount: 8000,
  count: 4,
  totalAmount: 20000,
  totalCount: 10,
  ...over
});

describe('MoneyUnreadMeter', () => {
  it('積読金額と蔵書総額を並べる', () => {
    render(<MoneyUnreadMeter unread={unread()} />);

    expect(screen.getByText('¥8,000')).toBeInTheDocument();
    expect(screen.getByText(/¥20,000/)).toBeInTheDocument();
  });

  it('金額と件数の両方で割合を出す', () => {
    render(<MoneyUnreadMeter unread={unread()} />);

    expect(screen.getByTestId('unread-amount-ratio')).toHaveTextContent('40%');
    expect(screen.getByTestId('unread-count-ratio')).toHaveTextContent('40%');
  });

  it('メーターの幅は金額の割合に一致する', () => {
    render(<MoneyUnreadMeter unread={unread()} />);

    expect(screen.getByTestId('unread-meter-fill')).toHaveStyle({ width: '40%' });
  });

  it('蔵書総額が 0 でもバー幅が NaN にならない', () => {
    // 分母だけ欠けた壊れた入力でも 0 除算で幅が NaN にならないこと
    render(<MoneyUnreadMeter unread={unread({ totalAmount: 0 })} />);

    expect(screen.getByTestId('unread-meter-fill')).toHaveStyle({ width: '0%' });
  });

  it('積読が無ければ達成として文言を出す', () => {
    // 空のメーターを出しても情報量が無いので、状態を文で言い切る
    render(<MoneyUnreadMeter unread={unread({ amount: 0, count: 0 })} />);

    expect(screen.getByText('積読はありません')).toBeInTheDocument();
    expect(screen.queryByTestId('unread-meter-fill')).not.toBeInTheDocument();
  });

  it('蔵書に有償作品が無ければ何も出さない', () => {
    const { container } = render(
      <MoneyUnreadMeter unread={unread({ amount: 0, count: 0, totalAmount: 0, totalCount: 0 })} />
    );

    expect(container).toBeEmptyDOMElement();
  });
});
