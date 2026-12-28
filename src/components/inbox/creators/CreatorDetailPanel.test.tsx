import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { PaymentDto, PaymentProposalsResponse } from '../../../services/api/inboxPaymentsApi';
import type { PlanConfirmResponse } from '../../../services/api/inboxPlansApi';
import type { CollectedPlanDto } from '../../../../server/helpers/inbox/payments/paymentDtoTypes';
import { ApiError } from '../../../services/apiFetch';
import { createMockCreatorInboxItem as mk } from '../../../test-utils/mockCreatorInboxItem';

// 旧 PayeeDetailPanel / PlanCreatorDetailPanel（撤去済み）のテストの主張を、統合したパネルへ移したもの。
// 決済の主張は profile / plans を持たない人（初期タブが決済）、プランの主張は決済 / プロフィールを
// 持たない人（初期タブがプラン）で行う。

vi.mock('../../../services/api', () => ({
  api: {
    getPaymentProposals: vi.fn(),
    importPaymentProposal: vi.fn(),
    skipPayments: vi.fn(),
    keepPaymentContractOpen: vi.fn(),
    confirmPlanCreator: vi.fn(),
    getInboxCreatorProfile: vi.fn(),
    // 見出しのマスタ側の画像（未設定として返す）
    getCreatorProfile: vi.fn(async (id: number) => ({ id, iconPath: null, coverPath: null })),
    confirmInboxCreator: vi.fn(),
    createCreator: vi.fn(),
    deleteInboxCreator: vi.fn(),
    getInboxCounts: vi.fn(async () => ({}))
  }
}));

import { api } from '../../../services/api';
import { CreatorDetailPanel } from './CreatorDetailPanel';

const mockProposals = vi.mocked(api.getPaymentProposals);
const mockImport = vi.mocked(api.importPaymentProposal);
const mockSkip = vi.mocked(api.skipPayments);
const mockConfirmPlans = vi.mocked(api.confirmPlanCreator);

const PLATFORM = 'サンプル支援サイト';
const pay = (id: number, day: string, over: Partial<PaymentDto> = {}): PaymentDto => ({
  id,
  platformId: 1,
  platform: PLATFORM,
  paymentId: `pay-${id}`,
  paidAt: `${day}T00:00:00.000Z`,
  paidDay: day,
  amount: 1000,
  currency: 'JPY',
  payee: { externalId: 'pay-4821', name: 'サークルみかん' },
  extra: null,
  receivedAt: '2026-01-01T00:00:00.000Z',
  contractId: null,
  skipped: false,
  ...over
});

const masterPlan = (id: number, name: string, over = {}) => ({
  id,
  name,
  tier: 1,
  authorId: 5,
  archived: false,
  contractAmounts: [{ amount: 1000, currency: 'JPY' }],
  fee: null,
  currency: null,
  supporting: false,
  ...over
});

function response(over: Partial<PaymentProposalsResponse> = {}): PaymentProposalsResponse {
  return {
    platform: PLATFORM,
    payee: { externalId: 'pay-4821', name: 'サークルみかん' },
    today: '2026-03-20',
    creator: { id: 5, name: 'サークルみかん' },
    match: 'name',
    creatorCandidates: [],
    payments: [pay(1, '2026-01-15'), pay(2, '2026-02-15')],
    contracts: [],
    proposals: [
      {
        kind: 'new',
        cycle: 'monthly',
        startedAt: '2026-01-15',
        endedAt: null,
        amount: 1000,
        currency: 'JPY',
        paymentIds: [1, 2]
      }
    ],
    plans: [masterPlan(3, '応援')],
    collectedPlans: [],
    ...over
  };
}

const reload = vi.fn();
const onConfirmed = vi.fn();

/** 決済だけを持つ人（初期タブ = 決済）。覚えた対応ではなく名前の一致で creator=5 */
const payItem = (over: Parameters<typeof mk>[0] = {}) =>
  mk({
    platformId: 1,
    platform: PLATFORM,
    externalId: 'pay-4821',
    name: 'サークルみかん',
    creator: { id: 5, name: 'サークルみかん' },
    match: 'name',
    payments: {
      pendingCount: 2,
      importedCount: 0,
      latestPaidDay: '2026-02-15',
      open: { new: 1, extend: 0, review: 0, end: 0 }
    },
    plans: null,
    profile: null,
    ...over
  });

function renderPanel(
  item: ReturnType<typeof mk>,
  props: Partial<React.ComponentProps<typeof CreatorDetailPanel>> = {}
) {
  render(
    <MemoryRouter>
      <CreatorDetailPanel item={item} reload={reload} onConfirmed={onConfirmed} {...props} />
    </MemoryRouter>
  );
  return userEvent.setup();
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockProposals.mockResolvedValue(response());
  mockImport.mockResolvedValue({ contractId: 1, linked: 2 });
  mockSkip.mockResolvedValue({ updated: 1 });
  // clearAllMocks は実装を戻さないので、見出しの画像のテストが差し替えた分をここで戻す
  vi.mocked(api.getCreatorProfile).mockImplementation(
    async (id: number) => ({ id, iconPath: null, coverPath: null }) as never
  );
  vi.mocked(api.getInboxCreatorProfile).mockResolvedValue({
    profile: { name: 'おにはり', links: [] },
    master: null,
    rows: []
  } as never);
});

describe('CreatorDetailPanel: 見出し・タブ', () => {
  it('見出し・meta 行（支払先 ID ・ プラットフォーム ・ 最終受信）・タブ 3 つ・マスタのクリエイター', async () => {
    renderPanel(payItem({ lastReceivedAt: new Date(2026, 9, 9, 12).toISOString() }));
    expect(screen.getByRole('heading', { name: 'サークルみかん' })).toBeInTheDocument();
    expect(
      screen.getByText('支払先 ID pay-4821 ・ サンプル支援サイト ・ 最終受信 2026-10-09')
    ).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'プロフィール',
      'プラン',
      '決済1'
    ]);
    expect(screen.getByText('マスタのクリエイター')).toBeInTheDocument();
    await screen.findByTestId('proposal-card');
  });

  it('初期タブは最初に未処理がある種類。タブを切り替えても決済の下書きは消えない', async () => {
    const user = renderPanel(
      payItem({
        profile: { id: 10, pending: true },
        plans: { planCount: 1, unregisteredCount: 1, goneUnboundCount: 0, plans: [] }
      })
    );
    expect(screen.getByRole('tab', { name: /^プロフィール/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await user.click(screen.getByRole('tab', { name: /^決済/ }));
    await screen.findByTestId('proposal-card');
    await user.click(screen.getByRole('tab', { name: /^プラン/ }));
    expect(screen.getByTestId('proposal-card')).not.toBeVisible();
    await user.click(screen.getByRole('tab', { name: /^決済/ }));
    expect(screen.getByTestId('proposal-card')).toBeVisible();
  });

  it('見出しのカバーはマスタに画像があればマスタ、無ければ届いた画像（出所のタグ付き）', async () => {
    vi.mocked(api.getInboxCreatorProfile).mockResolvedValue({
      profile: { name: 'おにはり', links: [], iconUrl: '/recv-icon.png', coverUrl: '/recv.webp' },
      master: null,
      rows: []
    } as never);
    vi.mocked(api.getCreatorProfile).mockResolvedValue({
      id: 5,
      iconPath: null,
      coverPath: 'creator-covers/5/cover-aaaaaaaaaaaa.webp'
    } as never);
    renderPanel(payItem({ profile: { id: 10, pending: true } }));
    const cover = await screen.findByTestId('creator-header-cover');
    await waitFor(() => expect(cover.querySelector('img')).not.toBeNull());
    await waitFor(() => expect(cover).toHaveTextContent('マスタ'));
    expect(cover.querySelector('img')?.getAttribute('src')).toContain(
      '/api/media/creators/5/cover'
    );
    expect(screen.getByTestId('creator-header-icon')).toHaveAttribute('src', '/recv-icon.png');
    expect(api.getCreatorProfile).toHaveBeenCalledWith(5);
  });

  it('SP は見出しを省く（名前は上部バーが出す）', async () => {
    renderPanel(payItem(), { variant: 'sp' });
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    await screen.findByTestId('proposal-card');
  });

  it('データの無いタブは空の注記', async () => {
    const user = renderPanel(payItem());
    await screen.findByTestId('proposal-card');
    await user.click(screen.getByRole('tab', { name: /^プラン/ }));
    expect(screen.getByText('プランはまだ届いていません')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /^プロフィール/ }));
    expect(screen.getByText('プロフィールはまだ届いていません')).toBeInTheDocument();
  });
});

describe('CreatorDetailPanel: 決済タブ', () => {
  it('案のカードと名前で一致のタグを出し、案は選択を伝えずに取る', async () => {
    renderPanel(payItem());
    expect(await screen.findByTestId('proposal-card')).toBeInTheDocument();
    expect(screen.getByText('名前で一致')).toBeInTheDocument();
    expect(screen.getByText('2026-01-15 〜 継続中')).toBeInTheDocument();
    expect(mockProposals).toHaveBeenCalledWith(PLATFORM, 'pay-4821', undefined);
  });

  it('額が一致するプランが 1 つなので既定で選ばれ、確定できる', async () => {
    renderPanel(payItem());
    await screen.findByTestId('proposal-card');
    expect(screen.getByRole('button', { name: '確定' })).toBeEnabled();
  });

  it('確定すると import を呼び、成功で案と一覧を取り直す（楽観更新しない）', async () => {
    const user = renderPanel(payItem());
    await screen.findByTestId('proposal-card');
    await user.click(screen.getByRole('button', { name: '確定' }));
    expect(mockImport).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: PLATFORM,
        payee: { externalId: 'pay-4821' },
        kind: 'new',
        paymentIds: [1, 2],
        target: { planId: 3 },
        creatorId: 5
      })
    );
    await waitFor(() => expect(mockProposals).toHaveBeenCalledTimes(2));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(screen.getByText('確定済み')).toBeInTheDocument();
  });

  it('案が古い（409）なら上の帯を出して取り直す。帯は閉じられる', async () => {
    mockImport.mockRejectedValueOnce(new ApiError(409, '案が古い'));
    const user = renderPanel(payItem());
    await screen.findByTestId('proposal-card');
    await user.click(screen.getByRole('button', { name: '確定' }));
    expect(
      await screen.findByText('案が更新されていたので取り直しました。確かめてから確定してください')
    ).toBeInTheDocument();
    await waitFor(() => expect(mockProposals).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.queryByText(/案が更新されていた/)).not.toBeInTheDocument();
  });

  it('重なりの 409 はカード内の警告枠にサーバーの文言を出す', async () => {
    mockImport.mockRejectedValueOnce(
      new ApiError(409, '同じ対象の契約と期間が重なります', { conflictId: 4 })
    );
    const user = renderPanel(payItem());
    await screen.findByTestId('proposal-card');
    await user.click(screen.getByRole('button', { name: '確定' }));
    const alert = await screen.findByRole('alert');
    expect(within(screen.getByTestId('proposal-card')).getByRole('alert')).toBe(alert);
    expect(alert).toHaveTextContent('同じ対象の契約と期間が重なります');
    expect(mockProposals).toHaveBeenCalledTimes(1);
  });

  it('「取り込まない」は未取り込みの決済 id だけを送る', async () => {
    const user = renderPanel(payItem());
    await screen.findByTestId('proposal-card');
    await user.click(screen.getByRole('button', { name: '取り込まない' }));
    expect(mockSkip).toHaveBeenCalledWith({ paymentIds: [1, 2], skipped: true });
  });

  it('すべて確定: 「0 / n 件を確定」から押すと順に import し、最後に取り直す', async () => {
    mockProposals.mockResolvedValue(
      response({
        proposals: [
          {
            kind: 'new',
            cycle: 'monthly',
            startedAt: '2026-01-15',
            endedAt: null,
            amount: 1000,
            currency: 'JPY',
            paymentIds: [1, 2]
          },
          {
            kind: 'new',
            cycle: 'once',
            startedAt: '2026-03-01',
            amount: 1000,
            currency: 'JPY',
            paymentIds: [3]
          }
        ],
        payments: [pay(1, '2026-01-15'), pay(2, '2026-02-15'), pay(3, '2026-03-01')]
      })
    );
    const user = renderPanel(payItem());
    await screen.findAllByTestId('proposal-card');
    expect(screen.getByText('0 / 2 件を確定')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'この支払先をすべて確定' }));
    await waitFor(() => expect(mockImport).toHaveBeenCalledTimes(2));
    expect(mockImport.mock.calls.map((c) => c[0].paymentIds)).toEqual([[1, 2], [3]]);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('プランが未選択の new があれば「すべて確定」は押せない', async () => {
    mockProposals.mockResolvedValue(response({ plans: [] }));
    renderPanel(payItem());
    await screen.findByTestId('proposal-card');
    expect(screen.getByRole('button', { name: 'この支払先をすべて確定' })).toBeDisabled();
  });

  it('案が無ければ「未処理の案はありません」', async () => {
    mockProposals.mockResolvedValue(response({ proposals: [] }));
    renderPanel(payItem());
    expect(await screen.findByText('未処理の案はありません')).toBeInTheDocument();
    expect(screen.queryByText(/件を確定/)).not.toBeInTheDocument();
  });

  it('取得に失敗したら文言を出す', async () => {
    mockProposals.mockRejectedValueOnce(new Error('取得できません'));
    renderPanel(payItem());
    expect(await screen.findByText('取得できません')).toBeInTheDocument();
  });

  it('重なりのエラーは、そのカードのプランなどの下書きを変えたら消える', async () => {
    mockProposals.mockResolvedValue(
      response({
        plans: [masterPlan(3, '応援'), masterPlan(4, '別プラン', { tier: 2, contractAmounts: [] })]
      })
    );
    mockImport.mockRejectedValueOnce(
      new ApiError(409, '同じ対象の契約と期間が重なります', { conflictId: 4 })
    );
    const user = renderPanel(payItem());
    await screen.findByTestId('proposal-card');
    await user.click(screen.getByRole('button', { name: '確定' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('重なります');
    await user.click(screen.getByRole('combobox', { name: 'プラン' }));
    await user.click(screen.getByRole('option', { name: /別プラン/ }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('proposals の読み込み中は、マスタのクリエイター欄（選択・作るリンク）を操作できない', async () => {
    let resolve: (v: PaymentProposalsResponse) => void = () => {};
    mockProposals.mockImplementation(() => new Promise((r) => (resolve = r)));
    renderPanel(payItem({ creator: null, match: null }));
    expect(screen.getByRole('combobox', { name: 'クリエイター' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /クリエイターを作る/ })).toBeDisabled();
    resolve(response({ creator: null, match: null }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /クリエイターを作る/ })).toBeEnabled()
    );
  });
});

describe('CreatorDetailPanel: 決済タブ（マスタのクリエイターの選び直し）', () => {
  // 候補が 2 件以上で未選択。プランの候補は全プラン（額が一致する別人のプランがある）
  const unresolved = () =>
    payItem({
      creator: null,
      match: null,
      creatorCandidates: [
        { id: 11, name: 'サークルみかん', distinguishingText: null, via: 'name' },
        { id: 12, name: 'みかん工房', distinguishingText: null, via: 'alias' }
      ]
    });

  it('選び直すと creatorId 付きで案を取り直し、タグは「選択済み」になる', async () => {
    mockProposals.mockImplementation(async (_p, _n, id) =>
      id === undefined ? response({ creator: null, match: null }) : response()
    );
    const user = renderPanel(unresolved());
    await screen.findByTestId('proposal-card');
    expect(screen.getByText('未対応')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'クリエイター' }));
    await user.click(screen.getByRole('option', { name: /みかん工房/ }));
    await waitFor(() => expect(mockProposals).toHaveBeenLastCalledWith(PLATFORM, 'pay-4821', 12));
    expect(await screen.findByText('選択済み')).toBeInTheDocument();
  });

  it('額が一致する別人のプランが裏で選ばれず、「確定」「すべて確定」が押せない', async () => {
    mockProposals.mockResolvedValue(response({ creator: null, match: null }));
    renderPanel(unresolved());
    await screen.findByTestId('proposal-card');
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'この支払先をすべて確定' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'プラン' })).toHaveTextContent(
      '先にクリエイターを選ぶ'
    );
  });

  it('クリエイターを選ぶと既定のプランが入り、確定できる', async () => {
    mockProposals.mockImplementation(async (_p, _n, id) =>
      id === undefined ? response({ creator: null, match: null }) : response()
    );
    const user = renderPanel(unresolved());
    await screen.findByTestId('proposal-card');
    await user.click(screen.getByRole('combobox', { name: 'クリエイター' }));
    await user.click(screen.getByRole('option', { name: /みかん工房/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: '確定' })).toBeEnabled());
    expect(screen.getByRole('button', { name: 'この支払先をすべて確定' })).toBeEnabled();
  });
});

describe('CreatorDetailPanel: 決済タブ（サイトのプラン）', () => {
  // マスタにプランが無く、月額が支払額と同じサイトのプランが届いている
  const site = (over: Partial<CollectedPlanDto> = {}): CollectedPlanDto => ({
    id: 41,
    name: 'スタンダードプラン',
    fee: 1000,
    currency: 'JPY',
    description: '毎月のラフをお届けします',
    adult: null,
    supporting: true,
    gone: false,
    planId: null,
    imageUrl: null,
    ...over
  });

  it('決済タブには「届いたプラン」の欄を出さない（プランタブにある）', async () => {
    mockProposals.mockResolvedValue(response({ plans: [], collectedPlans: [site()] }));
    renderPanel(payItem());
    await screen.findByTestId('proposal-card');
    expect(screen.queryByRole('button', { name: /届いたプラン/ })).not.toBeInTheDocument();
  });

  it('月額が支払額と同じサイトのプランが既定で選ばれ、確定で collectedPlanId と creatorId を送る', async () => {
    mockProposals.mockResolvedValue(response({ plans: [], collectedPlans: [site()] }));
    const user = renderPanel(payItem());
    await screen.findByTestId('proposal-card');
    expect(screen.getByRole('combobox', { name: 'プラン' })).toHaveTextContent(
      'スタンダードプラン'
    );
    await user.click(screen.getByRole('button', { name: '確定' }));
    expect(mockImport).toHaveBeenCalledWith(
      expect.objectContaining({ target: { collectedPlanId: 41 }, creatorId: 5 })
    );
  });

  it('クリエイター未確定でもサイトのプランは選ばれるが、確定できず理由が出る', async () => {
    mockProposals.mockResolvedValue(
      response({
        creator: null,
        match: null,
        plans: [masterPlan(3, '応援')],
        collectedPlans: [site()]
      })
    );
    renderPanel(
      payItem({
        creator: null,
        match: null,
        creatorCandidates: [
          { id: 11, name: 'サークルみかん', distinguishingText: null, via: 'name' },
          { id: 12, name: 'みかん工房', distinguishingText: null, via: 'alias' }
        ]
      })
    );
    const card = await screen.findByTestId('proposal-card');
    // 額が一致する別人のマスタのプラン（応援）は選ばれず、支払先自身のサイトのプランが入る
    expect(screen.getByRole('combobox', { name: 'プラン' })).toHaveTextContent(
      'スタンダードプラン'
    );
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    // 理由はカードの中にも出る（「すべて確定」の帯と同じ文）
    expect(
      within(card).getByText('先にマスタのクリエイターを選ぶか作ってください。')
    ).toBeInTheDocument();
  });
});

describe('CreatorDetailPanel: 決済タブ（処理済みも表示）', () => {
  const imported = () =>
    response({
      payments: [
        pay(1, '2026-01-15', { contractId: 9 }),
        pay(2, '2026-02-15', { skipped: true }),
        pay(3, '2026-03-15')
      ],
      contracts: [
        {
          id: 9,
          cycle: 'monthly',
          startedAt: '2026-01-15',
          endedAt: null,
          amount: 1000,
          currency: 'JPY',
          planId: 3,
          dismissedEndDay: null,
          label: 'サークルみかん / 応援'
        }
      ],
      proposals: []
    });

  it('OFF では「取り込み済みの契約」「取り込まない決済」を出さない', async () => {
    mockProposals.mockResolvedValue(imported());
    renderPanel(payItem(), { showDone: false });
    await screen.findByText('未処理の案はありません');
    expect(screen.queryByText('取り込み済みの契約')).not.toBeInTheDocument();
    expect(screen.queryByText('取り込まない決済')).not.toBeInTheDocument();
  });

  it('ON では取り込み済みの契約と、取り込まない決済（「取り込みに戻す」）を出す', async () => {
    mockProposals.mockResolvedValue(imported());
    const user = renderPanel(payItem(), { showDone: true });
    expect(await screen.findByText('取り込み済みの契約')).toBeInTheDocument();
    expect(screen.getByText(/サークルみかん \/ 応援/)).toBeInTheDocument();
    expect(screen.getByText('取り込まない決済')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '取り込みに戻す' }));
    expect(mockSkip).toHaveBeenCalledWith({ paymentIds: [2], skipped: false });
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });
});

describe('CreatorDetailPanel: プランタブ', () => {
  const plan = (id: number): CollectedPlanDto => ({
    id,
    name: `プラン${id}`,
    fee: 500,
    currency: 'JPY',
    description: null,
    adult: null,
    supporting: false,
    gone: false,
    planId: null,
    imageUrl: null
  });
  const ok: PlanConfirmResponse = {
    outcome: 'created',
    plans: { created: 2, updated: 0, bound: 0, renameSkipped: [], conflicts: [] },
    banners: { written: 0, failed: 0 }
  };
  /** プランだけを持つ人（初期タブ = プラン）。覚えた対応あり */
  const planItem = (over: Parameters<typeof mk>[0] = {}) =>
    mk({
      payments: null,
      profile: null,
      plans: { planCount: 2, unregisteredCount: 2, goneUnboundCount: 0, plans: [plan(1), plan(2)] },
      creator: { id: 7, name: '鬼針草' },
      match: 'remembered',
      ...over
    });

  it('見出し・meta 行・届いたプランを出す', () => {
    renderPanel(planItem({ lastReceivedAt: new Date(2026, 9, 9, 12).toISOString() }));
    expect(screen.getByRole('heading', { name: 'おにはり' })).toBeInTheDocument();
    expect(
      screen.getByText('支払先 ID c-1 ・ pixivFANBOX ・ 最終受信 2026-10-09')
    ).toBeInTheDocument();
    expect(screen.getAllByText('プラン1').length).toBeGreaterThan(0);
    expect(screen.queryByText(/案のカードで選んで/)).not.toBeInTheDocument();
  });

  it('SP は確定の帯が下端に固定される', () => {
    renderPanel(planItem(), { variant: 'sp' });
    expect(screen.getByTestId('plan-confirm-bar').className).toContain('sticky');
  });

  it('覚えた対応: セレクトに名前・タグ。確定の帯は「N 件をマスタに登録」', () => {
    renderPanel(planItem());
    expect(screen.getByText('覚えた対応')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'クリエイター' })).toHaveTextContent('鬼針草');
    expect(screen.getByRole('button', { name: '2 件をマスタに登録' })).toBeEnabled();
  });

  it('確定すると、覚えた人で送り、成功で reload と onConfirmed・結果の文', async () => {
    mockConfirmPlans.mockResolvedValue(ok);
    const user = renderPanel(planItem());
    await user.click(screen.getByRole('button', { name: '2 件をマスタに登録' }));
    expect(mockConfirmPlans).toHaveBeenCalledWith({
      platformId: 1,
      creatorExternalId: 'c-1',
      creatorId: 7
    });
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('2 件をマスタに反映しました');
  });

  it('失敗は alert に出す', async () => {
    mockConfirmPlans.mockRejectedValue(new Error('届いたプランがありません'));
    const user = renderPanel(planItem());
    await user.click(screen.getByRole('button', { name: '2 件をマスタに登録' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('届いたプランがありません');
  });

  it('未対応（候補なし）は選択が無いので確定できず、名前でクリエイターを作れる', () => {
    renderPanel(planItem({ creator: null, match: null }));
    expect(screen.getByRole('button', { name: '2 件をマスタに登録' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: '「おにはり」でクリエイターを作る' })
    ).toBeInTheDocument();
  });

  it('全件登録済みで対応も変えていなければ確定の帯は出ない', () => {
    renderPanel(
      planItem({
        plans: { planCount: 2, unregisteredCount: 0, goneUnboundCount: 0, plans: [plan(1)] }
      })
    );
    expect(screen.queryByTestId('plan-confirm-bar')).not.toBeInTheDocument();
  });

  it('消えた未登録だけなら帯は出て、補足と「この対応で反映」', () => {
    renderPanel(
      planItem({
        plans: { planCount: 2, unregisteredCount: 0, goneUnboundCount: 2, plans: [plan(1)] }
      })
    );
    expect(screen.getByText('サイトから消えた 2 件も廃止済みで登録される')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'この対応で反映' })).toBeInTheDocument();
  });
});

describe('CreatorDetailPanel: プロフィールタブ', () => {
  it('比較表と確定の帯。確定すると対応づけ（+ プラン・プロフィールの反映）を送る', async () => {
    vi.mocked(api.getInboxCreatorProfile).mockResolvedValue({
      profile: {
        id: 10,
        platformId: 1,
        platform: 'pixivFANBOX',
        externalId: 'c-1',
        name: 'おにはり',
        userId: null,
        description: null,
        links: [],
        category: null,
        adult: null,
        iconUrl: null,
        coverUrl: null,
        lastSeenAt: '2026-10-11T00:00:00.000Z'
      },
      master: null,
      rows: [{ field: 'icon', state: 'willReflect', addCount: 0 }]
    });
    vi.mocked(api.confirmInboxCreator).mockResolvedValue({
      outcome: 'created',
      plans: { created: 0, updated: 0, bound: 0, renameSkipped: [], conflicts: [] },
      banners: { written: 0, failed: 0 },
      profile: { icon: 'written', cover: 'none', adult: 'none', linksAdded: 0 }
    });
    const user = renderPanel(
      mk({
        payments: null,
        plans: null,
        creator: { id: 7, name: '鬼針草' },
        match: 'remembered'
      })
    );
    expect(await screen.findByText('確定で反映')).toBeInTheDocument();
    expect(api.getInboxCreatorProfile).toHaveBeenCalledWith(10, 7);
    await user.click(screen.getByRole('button', { name: 'この対応で確定' }));
    expect(api.confirmInboxCreator).toHaveBeenCalledWith({
      platformId: 1,
      externalId: 'c-1',
      creatorId: 7
    });
    expect(await screen.findByRole('status')).toHaveTextContent('アイコンを反映しました');
    expect(reload).toHaveBeenCalled();
  });

  describe('届いたプラン・プロフィールの削除', () => {
    const refresh = vi.fn(async () => {});
    const onError = vi.fn();
    const onGone = vi.fn();
    const deletion = { refresh, onError, onGone };
    const BTN = '届いたプラン・プロフィールを削除';
    const withPlans = (over: Parameters<typeof mk>[0] = {}) =>
      mk({ platformId: 1, externalId: 'c-1', payments: null, ...over });

    beforeEach(() => {
      refresh.mockClear();
      onError.mockClear();
      onGone.mockClear();
      vi.mocked(api.deleteInboxCreator).mockReset();
      vi.mocked(api.getInboxCreatorProfile).mockResolvedValue({
        profile: { name: 'おにはり', links: [] },
        master: null,
        rows: []
      } as never);
    });

    it('deletion が無ければ削除ボタンを出さない', () => {
      renderPanel(withPlans());
      expect(screen.queryByRole('button', { name: BTN })).toBeNull();
    });

    it('決済しかない人には出さない', () => {
      renderPanel(payItem(), { deletion });
      expect(screen.queryByRole('button', { name: BTN })).toBeNull();
    });

    it('確認 → 確定で鍵を渡して削除し、一覧を取り直す。決済が無ければ gone', async () => {
      vi.mocked(api.deleteInboxCreator).mockResolvedValue({} as never);
      const user = renderPanel(withPlans(), { deletion });
      await user.click(screen.getByRole('button', { name: BTN }));
      const dialog = await screen.findByRole('alertdialog');
      await user.click(within(dialog).getByRole('button', { name: '削除' }));
      await waitFor(() => expect(onGone).toHaveBeenCalled());
      expect(api.deleteInboxCreator).toHaveBeenCalledWith({ platformId: 1, externalId: 'c-1' });
      expect(refresh).toHaveBeenCalled();
    });

    it('決済が残る人は gone を通知しない', async () => {
      vi.mocked(api.deleteInboxCreator).mockResolvedValue({} as never);
      const user = renderPanel(withPlans({ payments: payItem().payments }), { deletion });
      await user.click(screen.getByRole('button', { name: BTN }));
      const dialog = await screen.findByRole('alertdialog');
      await user.click(within(dialog).getByRole('button', { name: '削除' }));
      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(onGone).not.toHaveBeenCalled();
    });

    it('キャンセルでは何も削除しない', async () => {
      const user = renderPanel(withPlans(), { deletion });
      await user.click(screen.getByRole('button', { name: BTN }));
      const dialog = await screen.findByRole('alertdialog');
      await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }));
      expect(api.deleteInboxCreator).not.toHaveBeenCalled();
      expect(onGone).not.toHaveBeenCalled();
    });

    it('失敗したらエラーを通知し、gone にしない', async () => {
      vi.mocked(api.deleteInboxCreator).mockRejectedValue(new Error('サーバーエラー'));
      const user = renderPanel(withPlans(), { deletion });
      await user.click(screen.getByRole('button', { name: BTN }));
      const dialog = await screen.findByRole('alertdialog');
      await user.click(within(dialog).getByRole('button', { name: '削除' }));
      await waitFor(() => expect(onError).toHaveBeenCalledWith('サーバーエラー'));
      expect(onGone).not.toHaveBeenCalled();
    });
  });
});
