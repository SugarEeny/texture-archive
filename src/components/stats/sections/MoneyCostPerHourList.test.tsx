import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MoneyCostPerHourList } from './MoneyCostPerHourList';
import type { StatsCostPerHourEntry } from '../../../services/api';

const entry = (over: Partial<StatsCostPerHourEntry> = {}): StatsCostPerHourEntry => ({
  contentId: 1,
  title: '元が取れた作品',
  amount: 1200,
  viewedMs: 12 * 3_600_000,
  yenPerHour: 100,
  ...over
});

describe('MoneyCostPerHourList', () => {
  it('見出しと行を出す', () => {
    render(<MoneyCostPerHourList title='元が取れた順' entries={[entry()]} />);

    expect(screen.getByText('元が取れた順')).toBeInTheDocument();
    expect(screen.getByText('元が取れた作品')).toBeInTheDocument();
  });

  it('単価・購入額・視聴時間を並べる', () => {
    render(<MoneyCostPerHourList title='元が取れた順' entries={[entry()]} />);

    expect(screen.getByText('¥100/時')).toBeInTheDocument();
    expect(screen.getByText('¥1,200')).toBeInTheDocument();
    expect(screen.getByText('12時間')).toBeInTheDocument();
  });

  it('視聴 0 の作品は単価をダッシュにする', () => {
    render(
      <MoneyCostPerHourList
        title='高くついた順'
        entries={[entry({ viewedMs: 0, yenPerHour: Number.POSITIVE_INFINITY })]}
      />
    );

    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('数値列は等幅・タイトルは省略記号で詰める', () => {
    render(<MoneyCostPerHourList title='元が取れた順' entries={[entry()]} />);

    expect(screen.getByText('元が取れた作品').className).toContain('truncate');
    expect(screen.getByText('¥100/時').className).toContain('tabular-nums');
  });

  it('0 件なら節ごと描画しない', () => {
    const { container } = render(<MoneyCostPerHourList title='元が取れた順' entries={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
