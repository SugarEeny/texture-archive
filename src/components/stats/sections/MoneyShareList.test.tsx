import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MoneyShareList } from './MoneyShareList';
import type { StatsSpendingShare } from '../../../services/api';

const share = (over: Partial<StatsSpendingShare> = {}): StatsSpendingShare => ({
  id: 1,
  name: 'ある出版社',
  amount: 6000,
  count: 3,
  ...over
});

const entries = [share(), share({ id: 2, name: '別の出版社', amount: 3000, count: 1 })];

describe('MoneyShareList', () => {
  it('見出しと明細を出す', () => {
    render(<MoneyShareList title='出版社別' entries={entries} />);

    expect(screen.getByText('出版社別')).toBeInTheDocument();
    expect(screen.getByText('ある出版社')).toBeInTheDocument();
    expect(screen.getByText('¥6,000')).toBeInTheDocument();
    expect(screen.getByText('3件')).toBeInTheDocument();
  });

  it('バー幅は一覧の最大額を基準にする', () => {
    render(<MoneyShareList title='出版社別' entries={entries} />);

    const bars = screen.getAllByTestId('share-bar-fill');
    expect(bars[0]).toHaveStyle({ width: '100%' });
    expect(bars[1]).toHaveStyle({ width: '50%' });
  });

  it('支出 0 だけなら描画しない（0除算のバーも出さない）', () => {
    // 以前は width 0% のバーを出していたが、実運用では ¥0 の出版社・作家が数百件になり得るため
    // 表示側で落とす方針にした（下の「実運用規模」の describe を参照）
    const { container } = render(
      <MoneyShareList title='出版社別' entries={[share({ amount: 0 })]} />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('注記を添えられる', () => {
    // 作家別は 1 作品を複数作家に満額計上するため合計が支出と一致しない
    render(<MoneyShareList title='クリエイター別' entries={entries} note='合計は支出と一致しません' />);

    expect(screen.getByText('合計は支出と一致しません')).toBeInTheDocument();
  });

  it('0 件なら節ごと描画しない', () => {
    const { container } = render(<MoneyShareList title='出版社別' entries={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe('MoneyShareList（実運用規模）', () => {
  /** 支出のある出版社2件 + 支出0の出版社を大量に持つ、実運用に近い入力 */
  const manyEntries = [
    { id: 1, name: '支出あり A', amount: 5000, count: 3 },
    { id: 2, name: '支出あり B', amount: 1200, count: 1 },
    ...Array.from({ length: 40 }, (_, i) => ({
      id: 100 + i,
      name: `未購入 ${i}`,
      amount: 0,
      count: 0
    }))
  ];

  it('支出が 0 の行は出さない', () => {
    // サーバは「0円の出版社も欠落させない」形で返す（種別内訳と同じ流儀）。
    // 出版社・作家はマスタが数百件になり得るので、表示側で落とさないと ¥0 の行で画面が埋まる
    render(<MoneyShareList title='出版社別' entries={manyEntries} />);

    expect(screen.queryByText('未購入 0')).toBeNull();
    expect(screen.getByText('支出あり A')).toBeInTheDocument();
  });

  it('件数が多いときは上位だけ出して残りは件数で示す', () => {
    const paid = Array.from({ length: 30 }, (_, i) => ({
      id: i + 1,
      name: `出版社 ${i}`,
      amount: 1000 - i,
      count: 1
    }));
    render(<MoneyShareList title='出版社別' entries={paid} />);

    const rows = screen.getAllByTestId('share-bar-fill');
    expect(rows.length).toBeLessThanOrEqual(10);
    expect(screen.getByText(/ほか 20件/)).toBeInTheDocument();
  });

  it('全て 0 なら節ごと出さない', () => {
    const { container } = render(
      <MoneyShareList title='出版社別' entries={manyEntries.filter((e) => e.amount === 0)} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
