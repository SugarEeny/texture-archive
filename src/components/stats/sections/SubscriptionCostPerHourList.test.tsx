import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SubscriptionCostPerHourList } from './SubscriptionCostPerHourList';
import type { StatsSubscriptionCostEntry } from '../../../services/api';

const entry = (over: Partial<StatsSubscriptionCostEntry> = {}): StatsSubscriptionCostEntry => ({
  targetKind: 'plan',
  targetId: 1,
  name: 'ある作家の月額プラン',
  amount: 1200,
  viewedMs: 12 * 3_600_000,
  yenPerHour: 100,
  ...over
});

describe('SubscriptionCostPerHourList', () => {
  it('対象名・支払額・閲覧時間・単価を並べる', () => {
    render(<SubscriptionCostPerHourList entries={[entry()]} />);

    expect(screen.getByText('ある作家の月額プラン')).toBeInTheDocument();
    expect(screen.getByText('¥1,200')).toBeInTheDocument();
    expect(screen.getByText('12時間')).toBeInTheDocument();
    expect(screen.getByText('¥100/時')).toBeInTheDocument();
  });

  it('プラン契約とプラットフォーム定額を見分けられる', () => {
    render(
      <SubscriptionCostPerHourList
        entries={[
          entry(),
          entry({ targetKind: 'platform', targetId: 2, name: 'ある定額サービス' })
        ]}
      />
    );

    expect(screen.getByText('プラン')).toBeInTheDocument();
    expect(screen.getByText('プラットフォーム')).toBeInTheDocument();
  });

  it('種別が違えば同じ id でも別の行として描く', () => {
    // targetId はプラン表とプラットフォーム表で独立した連番なので、id だけでは衝突する
    render(
      <SubscriptionCostPerHourList
        entries={[
          entry({ targetId: 1 }),
          entry({ targetKind: 'platform', targetId: 1, name: '別物' })
        ]}
      />
    );

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('サーバーが並べた順（コスパの良い順）をそのまま出す', () => {
    render(
      <SubscriptionCostPerHourList
        entries={[
          entry({ name: '安い方', yenPerHour: 100 }),
          entry({ targetId: 2, name: '高い方', yenPerHour: 9000 })
        ]}
      />
    );

    const names = screen.getAllByRole('listitem').map((row) => row.textContent);
    expect(names[0]).toContain('安い方');
  });

  /**
   * 分子は「選択期間内の支払」／分母は「全期間の閲覧時間」という非対称がある。
   * 30日で絞ると ¥1,000 ÷ 300時間 のような異様に安い単価が出るので、
   * 全期間以外では必ず断り書きを出す。
   */
  it('期間を絞っているときは分母が全期間である旨の注記を出す', () => {
    render(<SubscriptionCostPerHourList entries={[entry()]} periodLimited />);

    expect(screen.getByText(/閲覧時間は全期間/)).toBeInTheDocument();
  });

  it('全期間なら注記を出さない', () => {
    render(<SubscriptionCostPerHourList entries={[entry()]} />);

    expect(screen.queryByText(/閲覧時間は全期間/)).not.toBeInTheDocument();
  });

  it('0 件なら節ごと描画しない', () => {
    const { container } = render(<SubscriptionCostPerHourList entries={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
