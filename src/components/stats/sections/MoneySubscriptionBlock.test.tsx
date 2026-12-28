import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MoneySubscriptionBlock } from './MoneySubscriptionBlock';
import type { StatsMoney } from '../../../services/api';

type SubscriptionPart = Parameters<typeof MoneySubscriptionBlock>[0]['money'];

const empty: SubscriptionPart = {
  running: { monthlyAmount: 0, yearlyAmount: 0, activeCount: 0 },
  subscriptionCostPerHour: [],
  dormantSubscriptions: [],
  contractTimeline: []
};

const full = (over: Partial<SubscriptionPart> = {}): SubscriptionPart => ({
  running: { monthlyAmount: 2980, yearlyAmount: 35760, activeCount: 2 },
  subscriptionCostPerHour: [
    {
      targetKind: 'plan',
      targetId: 1,
      name: 'よく読むプラン',
      amount: 1200,
      viewedMs: 12 * 3_600_000,
      yenPerHour: 100
    }
  ],
  dormantSubscriptions: [
    {
      targetKind: 'platform',
      targetId: 2,
      name: '読まなくなった定額サービス',
      monthlyAmount: 980,
      monthsActive: 14,
      totalPaid: 13720,
      lastAcquiredAt: null,
      lastViewedAt: null
    }
  ],
  contractTimeline: [
    {
      targetKind: 'plan',
      targetId: 1,
      name: 'よく読むプラン',
      startMonth: '2026-01',
      endMonth: null,
      amount: 980,
      cycle: 'monthly'
    }
  ],
  ...over
});

describe('MoneySubscriptionBlock', () => {
  it('ランニングコスト・コスパ・放置・タイムラインを束ねて出す', () => {
    render(<MoneySubscriptionBlock money={full()} />);

    expect(screen.getByText('ランニングコスト')).toBeInTheDocument();
    expect(screen.getByText('サブスクのコスパ')).toBeInTheDocument();
    expect(screen.getByText('放置サブスク')).toBeInTheDocument();
    expect(screen.getByText('契約タイムライン')).toBeInTheDocument();
  });

  it('契約が 1 本も無ければ何も出さない', () => {
    // サブスクを使っていない蔵書で空の枠だけが並ぶのを避ける
    const { container } = render(<MoneySubscriptionBlock money={empty} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('一部が空でも残りは出す', () => {
    render(
      <MoneySubscriptionBlock
        money={full({ dormantSubscriptions: [], subscriptionCostPerHour: [] })}
      />
    );

    expect(screen.getByText('ランニングコスト')).toBeInTheDocument();
    expect(screen.queryByText('放置サブスク')).not.toBeInTheDocument();
    expect(screen.queryByText('サブスクのコスパ')).not.toBeInTheDocument();
  });

  it('解約済みの契約しか無くてもタイムラインは出す', () => {
    // 継続中が 0 でも「いつ契約していつ切ったか」は残しておく価値がある
    render(
      <MoneySubscriptionBlock money={{ ...empty, contractTimeline: full().contractTimeline }} />
    );

    expect(screen.getByText('契約タイムライン')).toBeInTheDocument();
  });

  it('期間を絞っているときはコスパの但し書きを伝える', () => {
    render(<MoneySubscriptionBlock money={full()} periodLimited />);

    expect(screen.getByText(/閲覧時間は全期間/)).toBeInTheDocument();
  });

  it('StatsMoney のサブスク部分だけを受け取る', () => {
    // 節全体を渡さない（Pick で narrow する規約）ことを型で固定する
    const money: Pick<
      StatsMoney,
      'running' | 'subscriptionCostPerHour' | 'dormantSubscriptions' | 'contractTimeline'
    > = full();

    render(<MoneySubscriptionBlock money={money} />);

    expect(screen.getByText('ランニングコスト')).toBeInTheDocument();
  });
});
