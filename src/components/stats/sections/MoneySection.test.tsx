import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resetRechartsForTest } from '../../../utils/chartClient';
import { MoneySection } from './MoneySection';
import type { StatsMoney } from '../../../services/api';

const money = (over: Partial<StatsMoney> = {}): StatsMoney => ({
  scope: 'all',
  from: '1970-01-01T00:00:00.000Z',
  to: '9999-12-31T00:00:00.000Z',
  // 月別の合計（20,000）とは別の値にして、タイルとグラフの見出しを取り違えないようにする
  paidTotal: 21000,
  subscriptionTotal: 5880,
  grandTotal: 26880,
  monthly: [
    {
      month: '2026-07',
      amount: 10940,
      count: 4,
      purchaseAmount: 8000,
      subscriptionAmount: 2940,
      subscriptionCount: 3
    },
    {
      month: '2026-08',
      amount: 14940,
      count: 6,
      purchaseAmount: 12000,
      subscriptionAmount: 2940,
      subscriptionCount: 3
    }
  ],
  yearly: [
    {
      year: '2026',
      amount: 25880,
      count: 10,
      purchaseAmount: 20000,
      subscriptionAmount: 5880,
      subscriptionCount: 6
    }
  ],
  savings: {
    listTotal: 30000,
    paidTotal: 20000,
    savedTotal: 10000,
    // 単純比（10000/30000 = 33%）とは違う値にして、加重平均をそのまま出すことを固定する
    averageDiscountRate: 0.325,
    contentCount: 10
  },
  unread: { amount: 8000, count: 4, totalAmount: 20000, totalCount: 10 },
  costPerHour: {
    best: [
      {
        contentId: 1,
        title: '元が取れた作品',
        amount: 1200,
        viewedMs: 12 * 3_600_000,
        yenPerHour: 100
      }
    ],
    worst: [
      { contentId: 2, title: '高くついた作品', amount: 5000, viewedMs: 3_600_000, yenPerHour: 5000 }
    ]
  },
  publisherShare: [{ id: 1, name: 'ある出版社', amount: 6000, count: 3 }],
  creatorShare: [{ id: 2, name: 'ある作家', amount: 4000, count: 2 }],
  running: { monthlyAmount: 2940, yearlyAmount: 35280, activeCount: 2 },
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

/** サブスクが 1 本も無い蔵書。既定のフィクスチャから subscription 由来だけを抜く */
const noSubscription = {
  subscriptionTotal: 0,
  grandTotal: 21000,
  running: { monthlyAmount: 0, yearlyAmount: 0, activeCount: 0 },
  subscriptionCostPerHour: [],
  dormantSubscriptions: [],
  contractTimeline: []
} satisfies Partial<StatsMoney>;

const state = (over: Partial<Parameters<typeof MoneySection>[0]> = {}) => ({
  data: null,
  isLoading: false,
  error: null,
  forbidden: false,
  ...over
});

beforeEach(() => {
  resetRechartsForTest();
});

/**
 * `/stats/money` は admin 限定で、非 admin には 403 が返る（useStatsMoney が forbidden を立てる）。
 * ここが崩れると一般ユーザーに購入額が漏れるので、**節ごと描画しない**ことを機械で固定する。
 */
describe('MoneySection（非 admin = forbidden）', () => {
  it('何も描画しない', () => {
    const { container } = render(<MoneySection {...state({ forbidden: true })} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('エラー表示にもしない（節の存在ごと隠す）', () => {
    render(<MoneySection {...state({ forbidden: true, error: '権限がありません' })} />);

    expect(screen.queryByText('権限がありません')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('取得済みのデータが残っていても金額を出さない', () => {
    // 期間切り替えで admin → 非 admin 相当の 403 に転んだ場合でも古い値を映さない
    const { container } = render(
      <MoneySection {...state({ forbidden: true, data: money(), isLoading: true })} />
    );

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText(/¥/)).not.toBeInTheDocument();
  });
});

describe('MoneySection（取得中・失敗）', () => {
  it('読み込み中は見出しを出さずプレースホルダーだけを置く', () => {
    // 403 が返るまでの一瞬でも「金銭・コスパ」の節名を見せない
    render(<MoneySection {...state({ isLoading: true })} />);

    expect(screen.getByTestId('section-skeleton')).toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('失敗時は日本語のメッセージを出す', () => {
    render(<MoneySection {...state({ error: '支出統計の取得に失敗しました' })} />);

    expect(screen.getByText('支出統計の取得に失敗しました')).toBeInTheDocument();
  });

  it('データも失敗も無ければ何も出さない', () => {
    const { container } = render(<MoneySection {...state()} />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe('MoneySection（表示）', () => {
  it('支出・節約・積読をタイルで並べる', () => {
    render(<MoneySection {...state({ data: money() })} />);

    expect(screen.getByRole('region', { name: '金銭・コスパ' })).toBeInTheDocument();
    expect(screen.getByText('¥21,000')).toBeInTheDocument();
    expect(screen.getByText('¥10,000')).toBeInTheDocument();
  });

  it('総支出・購入・サブスクを別々のタイルに分けて出す', () => {
    // 「合計だけ」だと固定費が見えず、「購入だけ」だと総額が実感とずれる
    render(<MoneySection {...state({ data: money() })} />);

    expect(screen.getByText('¥26,880')).toBeInTheDocument();
    expect(screen.getByText('¥21,000')).toBeInTheDocument();
    expect(screen.getByText('¥5,880')).toBeInTheDocument();
  });

  it('節の但し書きに購入とサブスクの両方を含める', () => {
    render(<MoneySection {...state({ data: money() })} />);

    expect(screen.getByText('購入 + サブスクリプション')).toBeInTheDocument();
  });

  it('サブスクの各節を配線する', () => {
    render(<MoneySection {...state({ data: money() })} />);

    expect(screen.getByText('ランニングコスト')).toBeInTheDocument();
    expect(screen.getByText('サブスクのコスパ')).toBeInTheDocument();
    expect(screen.getByText('放置サブスク')).toBeInTheDocument();
    expect(screen.getByText('契約タイムライン')).toBeInTheDocument();
  });

  it('サブスクしか無い蔵書でも節ごと畳まない', () => {
    // hasSpending が購入分しか見ていないと、定額サービスだけの利用者から節が丸ごと消える
    const subscriptionOnly = money({
      paidTotal: 0,
      monthly: [],
      yearly: [],
      savings: {
        listTotal: 0,
        paidTotal: 0,
        savedTotal: 0,
        averageDiscountRate: 0,
        contentCount: 0
      },
      unread: { amount: 0, count: 0, totalAmount: 0, totalCount: 0 },
      costPerHour: { best: [], worst: [] },
      publisherShare: [],
      creatorShare: []
    });
    render(<MoneySection {...state({ data: subscriptionOnly })} />);

    expect(screen.getByRole('region', { name: '金銭・コスパ' })).toBeInTheDocument();
    expect(screen.getByText('ランニングコスト')).toBeInTheDocument();
  });

  it('サブスクが無ければサブスクの節を出さない', () => {
    render(<MoneySection {...state({ data: money(noSubscription) })} />);

    expect(screen.queryByText('ランニングコスト')).not.toBeInTheDocument();
    expect(screen.queryByText('契約タイムライン')).not.toBeInTheDocument();
  });

  it('支出の推移を月と年で切り替えられる', async () => {
    // 年次は同じレスポンスに同梱されているので、切替で取り直さない（節ローカルの state）
    render(<MoneySection {...state({ data: money() })} />);

    await userEvent.click(screen.getByRole('button', { name: '年' }));

    expect(screen.getByRole('button', { name: '年' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '月' })).toHaveAttribute('aria-pressed', 'false');
  });

  /**
   * 節約額・積読・シェアは**作品単位**の指標なので購入分しか載らない。
   * 断らないと「積読が実感より少ない」「シェアの合計が総支出と合わない」と読まれる。
   */
  it('作品単位の指標が購入分のみであることを伝える', () => {
    render(<MoneySection {...state({ data: money() })} />);

    expect(screen.getByText(/平均割引率/)).toHaveTextContent('サブスクは含まない');
    expect(screen.getByText(/買ったまま一度も開いていない/)).toHaveTextContent(
      'サブスクは含まない'
    );
    expect(screen.getAllByText(/購入分のみ/).length).toBeGreaterThanOrEqual(2);
  });

  it('全期間ならコスパの分母についての但し書きを出さない', () => {
    render(<MoneySection {...state({ data: money() })} />);

    expect(screen.queryByText(/閲覧時間は全期間/)).not.toBeInTheDocument();
  });

  it('期間を絞っているときはコスパの分母が全期間である旨を伝える', () => {
    // 支払は期間内・閲覧時間は全期間という非対称があり、30日で絞ると単価が異様に安く出る
    render(
      <MoneySection
        {...state({
          data: money({ from: '2026-07-17T00:00:00.000Z', to: '2026-08-16T00:00:00.000Z' })
        })}
      />
    );

    expect(screen.getByText(/閲覧時間は全期間/)).toBeInTheDocument();
  });

  it('平均割引率はサーバーの加重平均をそのまま出す', () => {
    render(<MoneySection {...state({ data: money() })} />);

    expect(screen.getByText(/32\.5%/)).toBeInTheDocument();
  });

  it('支出推移・コスパ・シェアの節を出す', () => {
    render(<MoneySection {...state({ data: money() })} />);

    expect(screen.getByText('支出の推移')).toBeInTheDocument();
    expect(screen.getByText('元が取れた作品')).toBeInTheDocument();
    expect(screen.getByText('高くついた作品')).toBeInTheDocument();
    expect(screen.getByText('ある出版社')).toBeInTheDocument();
    expect(screen.getByText('ある作家')).toBeInTheDocument();
  });

  it('月別データが無ければ空のグラフを出さない', () => {
    render(<MoneySection {...state({ data: money({ monthly: [] }) })} />);

    expect(screen.queryByText('支出の推移')).not.toBeInTheDocument();
    expect(screen.queryByTestId('chart-frame')).not.toBeInTheDocument();
  });

  it('コスパの両端が空なら節ごと出さない', () => {
    render(<MoneySection {...state({ data: money({ costPerHour: { best: [], worst: [] } }) })} />);

    expect(screen.queryByText('元が取れた順')).not.toBeInTheDocument();
    expect(screen.queryByText('高くついた順')).not.toBeInTheDocument();
  });

  it('シェアが空なら節ごと出さない', () => {
    render(<MoneySection {...state({ data: money({ publisherShare: [], creatorShare: [] }) })} />);

    expect(screen.queryByText('出版社別')).not.toBeInTheDocument();
    expect(screen.queryByText('クリエイター別')).not.toBeInTheDocument();
  });

  it('支出が 1 件も無ければ節ごと出さない', () => {
    // 買った記録もサブスク契約もゼロの蔵書で ¥0 のタイルだけが並ぶのを避ける
    const empty = money({
      ...noSubscription,
      paidTotal: 0,
      monthly: [],
      savings: {
        listTotal: 0,
        paidTotal: 0,
        savedTotal: 0,
        averageDiscountRate: 0,
        contentCount: 0
      },
      unread: { amount: 0, count: 0, totalAmount: 0, totalCount: 0 },
      costPerHour: { best: [], worst: [] },
      publisherShare: [],
      creatorShare: []
    });
    const { container } = render(<MoneySection {...state({ data: empty })} />);

    expect(container).toBeEmptyDOMElement();
  });
});
