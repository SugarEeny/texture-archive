import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SubscriptionDeadList } from './SubscriptionDeadList';
import { SECTION_SERIES } from './sectionPalette';
import type { StatsDormantSubscription } from '../../../services/api';

const dormant = (over: Partial<StatsDormantSubscription> = {}): StatsDormantSubscription => ({
  targetKind: 'plan',
  targetId: 1,
  name: '読まなくなったプラン',
  monthlyAmount: 980,
  monthsActive: 14,
  totalPaid: 13720,
  lastAcquiredAt: '2026-01-05',
  lastViewedAt: '2026-02-11',
  ...over
});

describe('SubscriptionDeadList', () => {
  /**
   * 金銭統計で唯一「行動を促す」指標。解約するかどうかをこの一覧だけで決められるよう、
   * 「毎月いくら出ていくか」「これまでいくら払ったか」「いつから触っていないか」を全部出す。
   */
  it('解約判断に要る材料をすべて出す', () => {
    render(<SubscriptionDeadList entries={[dormant()]} />);

    expect(screen.getByText('読まなくなったプラン')).toBeInTheDocument();
    expect(screen.getByText('¥980/月')).toBeInTheDocument();
    expect(screen.getByText(/継続 14ヶ月/)).toBeInTheDocument();
    expect(screen.getByText(/累計 ¥13,720/)).toBeInTheDocument();
    expect(screen.getByText(/最終取得 2026-01-05/)).toBeInTheDocument();
    expect(screen.getByText(/最終閲覧 2026-02-11/)).toBeInTheDocument();
  });

  it('一度も取得・閲覧していない契約は「なし」と出す', () => {
    // null を空欄にすると「取り忘れ」と「そもそも一度も使っていない」が同じ見た目になる
    render(
      <SubscriptionDeadList entries={[dormant({ lastAcquiredAt: null, lastViewedAt: null })]} />
    );

    expect(screen.getByText(/最終取得 なし/)).toBeInTheDocument();
    expect(screen.getByText(/最終閲覧 なし/)).toBeInTheDocument();
  });

  it('放置ぶんの月額合計を見出しに添える', () => {
    // 「これを全部やめれば毎月いくら浮くか」が一目で分かる
    render(
      <SubscriptionDeadList
        entries={[dormant(), dormant({ targetId: 2, name: 'もう一本', monthlyAmount: 500 })]}
      />
    );

    expect(screen.getByText('¥1,480/月')).toBeInTheDocument();
  });

  it('1 件だけなら合計を見出しに重ねない', () => {
    // 行の月額とまったく同じ数字が 2 度並ぶと、合計なのか単価なのか読めなくなる
    render(<SubscriptionDeadList entries={[dormant()]} />);

    expect(screen.getAllByText('¥980/月')).toHaveLength(1);
  });

  it('プラン契約とプラットフォーム定額を見分けられる', () => {
    render(
      <SubscriptionDeadList
        entries={[
          dormant(),
          dormant({ targetKind: 'platform', targetId: 2, name: 'ある定額サービス' })
        ]}
      />
    );

    expect(screen.getByText('プラン')).toBeInTheDocument();
    expect(screen.getByText('プラットフォーム')).toBeInTheDocument();
  });

  it('要対応の系列色で目印を付ける', () => {
    render(<SubscriptionDeadList entries={[dormant()]} />);

    expect(screen.getByTestId('dormant-marker').className).toContain(
      SECTION_SERIES.attention.colorClass
    );
  });

  it('種別が違えば同じ id でも別の行として描く', () => {
    render(
      <SubscriptionDeadList
        entries={[
          dormant({ targetId: 1 }),
          dormant({ targetKind: 'platform', targetId: 1, name: '別物' })
        ]}
      />
    );

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('放置サブスクが無ければ節ごと描画しない', () => {
    const { container } = render(<SubscriptionDeadList entries={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
