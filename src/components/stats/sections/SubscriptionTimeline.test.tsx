import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SubscriptionTimeline } from './SubscriptionTimeline';
import type { StatsContractSpan } from '../../../services/api';

const span = (over: Partial<StatsContractSpan> = {}): StatsContractSpan => ({
  targetKind: 'plan',
  targetId: 1,
  name: 'ある月額プラン',
  startMonth: '2026-01',
  endMonth: null,
  amount: 980,
  cycle: 'monthly',
  ...over
});

const bars = () => screen.getAllByTestId('timeline-bar');

/**
 * 2026-01 開始・now = 2026-08 なら軸は 8 ヶ月（1 ヶ月 = 12.5%）。
 * 期待値は割合を手で割り出して置く（実装と同じ式で計算し直さない）。
 */
const NOW = '2026-08';

describe('SubscriptionTimeline', () => {
  it('契約ごとに 1 本の帯を描く', () => {
    render(
      <SubscriptionTimeline
        spans={[span(), span({ targetId: 2, name: '別のプラン', startMonth: '2026-03' })]}
        nowMonth={NOW}
      />
    );

    expect(bars()).toHaveLength(2);
  });

  it('開始月の位置と契約の長さを割合で置く', () => {
    render(<SubscriptionTimeline spans={[span({ endMonth: '2026-03' })]} nowMonth={NOW} />);

    // 2026-01 開始で 2026-03 まで = 先頭から 3 ヶ月ぶん（3/8 = 37.5%）
    const [bar] = bars();
    expect(bar.style.left).toBe('0%');
    expect(bar.style.width).toBe('37.5%');
  });

  it('継続中の契約は右端まで伸ばす', () => {
    render(
      <SubscriptionTimeline
        spans={[
          span({ startMonth: '2026-06' }),
          span({ targetId: 2, name: '軸を 2026-01 から始めるための契約', endMonth: '2026-03' })
        ]}
        nowMonth={NOW}
      />
    );

    // 2026-06 開始（先頭から 5 ヶ月目 = 62.5%）から今月まで（3/8 = 37.5%）で右端に届く
    const [bar] = bars();
    expect(bar.style.left).toBe('62.5%');
    expect(bar.style.width).toBe('37.5%');
    expect(bar.dataset.ongoing).toBe('true');
  });

  it('継続中と解約済みを角の形で描き分ける', () => {
    // 右端が切り落とされている = まだ続いている、の意。色を変えないのは
    // 同じ系列（サブスク）であることを崩さないため
    render(
      <SubscriptionTimeline
        spans={[span(), span({ targetId: 2, name: '解約済み', endMonth: '2026-03' })]}
        nowMonth={NOW}
      />
    );

    const [ongoing, ended] = bars();
    expect(ongoing.className).not.toContain('rounded-full');
    expect(ended.className).toContain('rounded-full');
  });

  it('買い切り（1回のみ）は幅を持たない点として置く', () => {
    render(
      <SubscriptionTimeline
        spans={[span({ cycle: 'once', startMonth: '2026-03', amount: 3000 })]}
        nowMonth={NOW}
      />
    );

    const [bar] = bars();
    expect(bar.dataset.cycle).toBe('once');
    // 1 ヶ月ぶん（12.5%）より細い。ただし 0 にはしない（見えなくなる）
    expect(Number.parseFloat(bar.style.width)).toBeGreaterThan(0);
    expect(Number.parseFloat(bar.style.width)).toBeLessThan(12.5);
  });

  /**
   * この図の目的は「間を空けて同じプランを再契約した」が見えること。
   * 同じ対象の帯が離れた行に散ると、2 本が同じ契約先だと気付けない。
   */
  it('同じ対象の帯を隣り合わせ、契約の古い順に並べる', () => {
    render(
      <SubscriptionTimeline
        spans={[
          span({ startMonth: '2026-06' }),
          span({ targetKind: 'platform', targetId: 1, name: 'ある定額サービス' }),
          span({ startMonth: '2026-01', endMonth: '2026-03' })
        ]}
        nowMonth={NOW}
      />
    );

    expect(bars().map((bar) => bar.dataset.target)).toEqual(['plan:1', 'plan:1', 'platform:1']);
    expect(bars()[0].style.left).toBe('0%');
  });

  it('帯に対象名と契約期間と金額をツールチップで添える', () => {
    render(<SubscriptionTimeline spans={[span({ endMonth: '2026-03' })]} nowMonth={NOW} />);

    const [bar] = bars();
    expect(bar.title).toContain('ある月額プラン');
    expect(bar.title).toContain('2026-01〜2026-03');
    expect(bar.title).toContain('¥980/月');
  });

  it('継続中はツールチップでも終わりを「継続中」と書く', () => {
    render(<SubscriptionTimeline spans={[span()]} nowMonth={NOW} />);

    expect(bars()[0].title).toContain('継続中');
  });

  it('軸の両端に期間を出す', () => {
    render(<SubscriptionTimeline spans={[span()]} nowMonth={NOW} />);

    expect(screen.getByText('26/01')).toBeInTheDocument();
    expect(screen.getByText('26/08')).toBeInTheDocument();
  });

  it('月キーとして読めない契約は捨てる', () => {
    render(
      <SubscriptionTimeline
        spans={[span(), span({ targetId: 2, startMonth: 'bogus' })]}
        nowMonth={NOW}
      />
    );

    expect(bars()).toHaveLength(1);
  });

  it('本数が多い場合は上位だけ描いて残りは件数で示す', () => {
    const many = Array.from({ length: 14 }, (_, i) =>
      span({ targetId: i + 1, name: `プラン${i + 1}` })
    );
    render(<SubscriptionTimeline spans={many} nowMonth={NOW} />);

    expect(bars()).toHaveLength(12);
    expect(screen.getByText('ほか 2件')).toBeInTheDocument();
  });

  it('現在月を渡さなくても描ける', () => {
    // 既定は今日（継続中の帯を今日まで伸ばすため軸の右端が要る）
    render(<SubscriptionTimeline spans={[span()]} />);

    expect(bars()).toHaveLength(1);
  });

  it('契約が無ければ節ごと描画しない', () => {
    const { container } = render(<SubscriptionTimeline spans={[]} nowMonth={NOW} />);

    expect(container).toBeEmptyDOMElement();
  });
});
