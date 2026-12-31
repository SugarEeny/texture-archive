import { describe, expect, it, vi, beforeEach } from 'vitest';
import { resetInboxCountsForTest } from '../utils/inboxCountsStore';
import { getClientId, resetClientIdForTest } from '../utils/clientId';
import {
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  type ServerEventSourceLike
} from '../utils/serverEventsStore';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { PaymentProposalsResponse } from '../services/api/inboxPaymentsApi';
import type { PlanConfirmResponse } from '../services/api/inboxPlansApi';
import type { CollectedPlanDto } from '../../server/helpers/inbox/payments/paymentDtoTypes';
import { createMockCreatorInboxItem as mk } from '../test-utils/mockCreatorInboxItem';

// 旧決済・プランページのテスト（撤去済み） の主張を、統合したページへ移したもの。
// 決済の主張は決済だけを持つ人（初期タブが決済）、プランの主張はプランだけを持つ人で行う。

vi.mock('../services/api', () => ({
  api: {
    getInboxCreators: vi.fn(),
    getSameCreators: vi.fn(async () => ({ groups: [], separated: [] })),
    getInboxCreatorProfile: vi.fn(),
    // 見出しのマスタ側の画像（未設定として返す）
    getCreatorProfile: vi.fn(async (id: number) => ({ id, iconPath: null, coverPath: null })),
    confirmInboxCreator: vi.fn(),
    getPaymentProposals: vi.fn(),
    importPaymentProposal: vi.fn(),
    skipPayments: vi.fn(),
    keepPaymentContractOpen: vi.fn(),
    confirmPlanCreator: vi.fn(),
    getInboxCounts: vi.fn(),
    createCreator: vi.fn(),
    createSubscriptionPlan: vi.fn(),
    getPlatforms: vi.fn().mockResolvedValue([])
  }
}));

const mockRefresh = vi.fn().mockResolvedValue(undefined);
vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({
    creatorsWithId: [
      { id: 5, name: '山田太郎', distinguishingText: null },
      { id: 7, name: '鬼針草', distinguishingText: null }
    ],
    platforms: [],
    isLoaded: true,
    refresh: mockRefresh
  })
}));

import { api } from '../services/api';
import InboxCreatorsPage from './InboxCreatorsPage';

const mockList = vi.mocked(api.getInboxCreators);
const mockCounts = vi.mocked(api.getInboxCounts);
const mockProposals = vi.mocked(api.getPaymentProposals);
const mockImport = vi.mocked(api.importPaymentProposal);
const mockConfirmPlans = vi.mocked(api.confirmPlanCreator);
const mockCreateCreator = vi.mocked(api.createCreator);
const mockCreatePlan = vi.mocked(api.createSubscriptionPlan);

const PLATFORM = 'サンプル支援サイト';
const payOnly = (over: Parameters<typeof mk>[0] = {}) =>
  mk({
    platformId: 1,
    platform: PLATFORM,
    externalId: 'p1',
    name: '山田太郎',
    creator: { id: 5, name: '山田太郎' },
    match: 'name',
    plans: null,
    profile: null,
    ...over
  });

const A = payOnly();
const B = payOnly({ externalId: 'p2', name: 'サークルみかん' });
const DONE = payOnly({
  externalId: 'p3',
  name: '鈴木一郎',
  payments: {
    pendingCount: 0,
    importedCount: 4,
    latestPaidDay: '2026-01-01',
    open: { new: 0, extend: 0, review: 0, end: 0 }
  }
});

const plan = (id: number, over: Partial<CollectedPlanDto> = {}): CollectedPlanDto => ({
  id,
  name: `プラン${id}`,
  fee: 500,
  currency: 'JPY',
  description: null,
  adult: null,
  supporting: false,
  gone: false,
  planId: null,
  imageUrl: null,
  ...over
});
/** プランだけを持つ人（初期タブ = プラン） */
const planOnly = (over: Parameters<typeof mk>[0] = {}) =>
  mk({
    platformId: 1,
    platform: PLATFORM,
    externalId: 'pl1',
    name: 'おにはり',
    payments: null,
    profile: null,
    creator: { id: 7, name: '鬼針草' },
    match: 'remembered',
    plans: { planCount: 2, unregisteredCount: 2, goneUnboundCount: 0, plans: [plan(1), plan(2)] },
    ...over
  });
const okPlans: PlanConfirmResponse = {
  outcome: 'created',
  plans: { created: 2, updated: 0, bound: 0, renameSkipped: [], conflicts: [] },
  banners: { written: 0, failed: 0 }
};

function proposalsFor(externalId: string, name: string): PaymentProposalsResponse {
  return {
    platform: PLATFORM,
    payee: { externalId, name },
    today: '2026-03-20',
    creator: { id: 5, name },
    match: 'name',
    creatorCandidates: [],
    payments: [
      {
        id: 1,
        platformId: 1,
        platform: PLATFORM,
        paymentId: `${externalId}-1`,
        paidAt: '2026-01-15T00:00:00.000Z',
        paidDay: '2026-01-15',
        amount: 1000,
        currency: 'JPY',
        payee: { externalId, name },
        extra: null,
        receivedAt: '2026-01-01T00:00:00.000Z',
        contractId: null,
        skipped: false
      }
    ],
    contracts: [],
    proposals: [
      {
        kind: 'new',
        cycle: 'once',
        startedAt: '2026-01-15',
        amount: 1000,
        currency: 'JPY',
        paymentIds: [1]
      }
    ],
    plans: [
      {
        id: 3,
        name: '応援',
        tier: 1,
        authorId: 5,
        archived: false,
        contractAmounts: [{ amount: 1000, currency: 'JPY' }],
        fee: null,
        currency: null,
        supporting: false
      }
    ],
    collectedPlans: []
  };
}

class FakeEventSource implements ServerEventSourceLike {
  readyState = 0;
  close = vi.fn();
  private listeners = new Map<string, Array<(ev: Event) => void>>();
  addEventListener(type: string, l: (ev: Event) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
  }
  fire(type: string, ev: Event): void {
    for (const l of this.listeners.get(type) ?? []) l(ev);
  }
}
let source: FakeEventSource;
const fireInbox = (origins: Array<string | null>) =>
  act(() => {
    source.fire('inbox', new MessageEvent('inbox', { data: JSON.stringify({ origins }) }));
  });

function renderPage(entry = '/inbox/creators') {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <InboxCreatorsPage />
    </MemoryRouter>
  );
  return userEvent.setup();
}

const openDrawer = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: '絞り込み' }));
  return screen.findByRole('dialog', { name: '絞り込み' });
};

beforeEach(() => {
  resetServerEventsForTest();
  resetClientIdForTest();
  source = new FakeEventSource();
  setEventSourceFactoryForTest(() => source);
  enableServerEvents();
  resetInboxCountsForTest();
  vi.clearAllMocks();
  localStorage.clear();
  mockList.mockResolvedValue({ items: [A, B, DONE] });
  mockCounts.mockResolvedValue({ metadata: 3, creators: 7, publishers: 0 });
  mockProposals.mockImplementation(async (_p, id) =>
    proposalsFor(id, id === 'p1' ? '山田太郎' : 'サークルみかん')
  );
  mockImport.mockResolvedValue({ contractId: 1, linked: 1 });
  vi.mocked(api.getInboxCreatorProfile).mockResolvedValue({
    profile: { name: 'おにはり', links: [] },
    master: null,
    rows: []
  } as never);
});

describe('InboxCreatorsPage（PC）', () => {
  it('見出し（title-lg の h1）と検索欄を出し、件数付きの切り替えは持たない', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'クリエイターの取り込み' })).toBeVisible();
    expect(screen.getByPlaceholderText('クリエイター名で検索')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '取り込みの種類' })).not.toBeInTheDocument();
    await screen.findByRole('option', { name: /山田太郎/ });
  });

  it('読み込み中はスピナー、読み込み後は処理済みを隠した一覧で、先頭が選ばれて右に詳細が出る', async () => {
    renderPage();
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: /山田太郎/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByRole('option', { name: /サークルみかん/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /鈴木一郎/ })).not.toBeInTheDocument();
    expect(await screen.findByTestId('proposal-card')).toBeInTheDocument();
    expect(mockProposals).toHaveBeenCalledWith(PLATFORM, 'p1', undefined);
    expect(screen.getByRole('heading', { level: 2, name: '山田太郎' })).toBeInTheDocument();
  });

  it('キャプションに「N / M クリエイター」と、未処理の種類のチップ（人数つき）・未処理の人数を出す', async () => {
    renderPage();
    await screen.findByRole('option', { name: /山田太郎/ });
    expect(screen.getByText(/\/ 3 クリエイター/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^決済/ })[0]).toHaveTextContent('2');
    expect(screen.getByText('未処理 2 人')).toBeInTheDocument();
  });

  it('別のクリエイターを選ぶと、右ペインがその人に切り替わる', async () => {
    const user = renderPage();
    await screen.findByTestId('proposal-card');
    await user.click(screen.getByRole('option', { name: /サークルみかん/ }));
    await waitFor(() => expect(mockProposals).toHaveBeenLastCalledWith(PLATFORM, 'p2', undefined));
    expect(await screen.findByRole('heading', { level: 2, name: 'サークルみかん' })).toBeVisible();
  });

  it('?creator= があればそのクリエイターを初期選択する', async () => {
    renderPage('/inbox/creators?creator=1%3Ap2');
    await waitFor(() => expect(mockProposals).toHaveBeenCalledWith(PLATFORM, 'p2', undefined));
    expect(await screen.findByRole('heading', { level: 2, name: 'サークルみかん' })).toBeVisible();
  });

  it('決済を確定すると import し、成功で一覧・案・件数を取り直す', async () => {
    const user = renderPage();
    await screen.findByTestId('proposal-card');
    await user.click(screen.getByRole('button', { name: '確定' }));
    expect(mockImport).toHaveBeenCalledWith(
      expect.objectContaining({ payee: { externalId: 'p1' }, kind: 'new', paymentIds: [1] })
    );
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(mockProposals).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(mockCounts).toHaveBeenCalledTimes(2));
  });

  it('プランを確定すると一覧と件数を取り直し、外れた人の次（先頭）へ移る', async () => {
    const P = planOnly();
    mockList.mockResolvedValue({ items: [P, B, DONE] });
    mockConfirmPlans.mockResolvedValue(okPlans);
    const user = renderPage();
    await screen.findByRole('option', { name: /おにはり/ });
    mockList.mockResolvedValue({
      items: [
        {
          ...P,
          plans: { planCount: 2, unregisteredCount: 0, goneUnboundCount: 0, plans: [plan(1)] }
        },
        B,
        DONE
      ]
    });
    await user.click(screen.getByRole('button', { name: '2 件をマスタに登録' }));
    expect(mockConfirmPlans).toHaveBeenCalledWith({
      platformId: 1,
      creatorExternalId: 'pl1',
      creatorId: 7
    });
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(mockCounts).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.queryByRole('option', { name: /おにはり/ })).not.toBeInTheDocument()
    );
    expect(screen.getByRole('option', { name: /サークルみかん/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  describe('絞り込み', () => {
    it('「処理済みも表示」を ON にすると処理済みだけの人も並び、バッジとチップに出る', async () => {
      const user = renderPage();
      await screen.findByRole('option', { name: /山田太郎/ });
      const drawer = await openDrawer(user);
      await user.click(within(drawer).getByRole('switch', { name: '処理済みも表示' }));
      // ドロワーが開いている間は背後が aria-hidden になるので、閉じてから一覧を見る
      await user.keyboard('{Escape}');
      expect(await screen.findByRole('option', { name: /鈴木一郎/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '絞り込み（1件適用中）' })).toBeInTheDocument();
      expect(screen.getByText('処理済みを含む')).toBeInTheDocument();
    });

    it('未処理の種類のチップで絞れる（プランが未処理の人だけ）。もう一度押すと外れる', async () => {
      mockList.mockResolvedValue({ items: [A, planOnly()] });
      const user = renderPage();
      await screen.findByRole('option', { name: /山田太郎/ });
      const chip = screen.getAllByRole('button', { name: /^プラン/ })[0];
      await user.click(chip);
      expect(chip).toHaveAttribute('aria-pressed', 'true');
      await waitFor(() =>
        expect(screen.queryByRole('option', { name: /山田太郎/ })).not.toBeInTheDocument()
      );
      expect(screen.getByRole('option', { name: /おにはり/ })).toBeInTheDocument();
      await user.click(chip);
      expect(await screen.findByRole('option', { name: /山田太郎/ })).toBeInTheDocument();
    });

    it('名前の検索はひらがな / カタカナを区別せず、バッジには数えない', async () => {
      mockList.mockResolvedValue({ items: [{ ...A, name: 'ヤマダタロウ' }, B] });
      const user = renderPage();
      await screen.findByRole('option', { name: /ヤマダタロウ/ });
      await user.type(screen.getByPlaceholderText('クリエイター名で検索'), 'やまだ');
      await waitFor(() =>
        expect(screen.queryByRole('option', { name: /サークルみかん/ })).not.toBeInTheDocument()
      );
      expect(screen.getByRole('option', { name: /ヤマダタロウ/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '絞り込み' })).toBeInTheDocument();
    });

    it('プラットフォームを選ぶとバッジとチップに出る', async () => {
      mockList.mockResolvedValue({ items: [A, { ...B, platformId: 2, platform: 'Fantia' }] });
      const user = renderPage();
      await screen.findByRole('option', { name: /山田太郎/ });
      const drawer = await openDrawer(user);
      fireEvent.pointerDown(within(drawer).getByRole('combobox', { name: 'プラットフォーム' }), {
        button: 0,
        ctrlKey: false,
        pointerType: 'mouse'
      });
      fireEvent.click(await screen.findByRole('option', { name: 'Fantia' }));
      // Select の選択ではドロワーは閉じない
      expect(screen.getByRole('dialog', { name: '絞り込み' })).toBeInTheDocument();
      await user.keyboard('{Escape}');
      await waitFor(() =>
        expect(screen.queryByRole('option', { name: /山田太郎/ })).not.toBeInTheDocument()
      );
      expect(screen.getByRole('button', { name: '絞り込み（1件適用中）' })).toBeInTheDocument();
      expect(screen.getByText('Fantia')).toBeInTheDocument();
    });
  });

  describe('空の状態', () => {
    it('検索で 0 件なら「条件に合うクリエイターはいません」→「絞り込みを外す」で戻る', async () => {
      const user = renderPage();
      await screen.findByRole('option', { name: /山田太郎/ });
      await user.type(screen.getByPlaceholderText('クリエイター名で検索'), 'zzzz');
      expect(await screen.findByText('条件に合うクリエイターはいません')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '絞り込みを外す' }));
      expect(await screen.findByRole('option', { name: /山田太郎/ })).toBeInTheDocument();
      expect(screen.getByPlaceholderText('クリエイター名で検索')).toHaveValue('');
    });

    it('1 件も届いていなければ「取り込めるクリエイターはまだいません」', async () => {
      mockList.mockResolvedValue({ items: [] });
      renderPage();
      expect(await screen.findByText('取り込めるクリエイターはまだいません')).toBeInTheDocument();
      expect(screen.queryByTestId('proposal-card')).not.toBeInTheDocument();
    });

    it('未処理の人が 1 人もいなければ「すべて処理済みです」。スイッチで処理済みを出せる', async () => {
      mockList.mockResolvedValue({ items: [DONE] });
      const user = renderPage();
      expect(await screen.findByText('すべて処理済みです')).toBeInTheDocument();
      await user.click(screen.getByRole('switch', { name: '処理済みも表示' }));
      expect(await screen.findByRole('option', { name: /鈴木一郎/ })).toBeInTheDocument();
    });

    it('取得に失敗したら文言を出す', async () => {
      mockList.mockRejectedValue(new Error('権限がありません'));
      renderPage();
      expect(await screen.findByText('権限がありません')).toBeInTheDocument();
    });

    it('件数の取得に失敗しても画面は動く', async () => {
      mockCounts.mockRejectedValue(new Error('x'));
      renderPage();
      expect(await screen.findByRole('option', { name: /山田太郎/ })).toBeInTheDocument();
    });
  });

  describe('その場で作る', () => {
    it('未対応（候補 0 件）の「『X』でクリエイターを作る」は名前だけで作り、MasterData の取り直しの後に選んで取り直す', async () => {
      mockList.mockResolvedValue({
        items: [{ ...A, creator: null, match: null }, B]
      });
      mockProposals.mockImplementation(async (_p, id, creatorId) =>
        creatorId === undefined
          ? { ...proposalsFor(id, '山田太郎'), creator: null, match: null }
          : { ...proposalsFor(id, '山田太郎'), creator: { id: creatorId, name: '山田太郎' } }
      );
      mockCreateCreator.mockResolvedValue({ id: 77, name: '山田太郎' } as never);
      const user = renderPage();
      await screen.findByTestId('proposal-card');
      const listCallsBefore = mockList.mock.calls.length;
      await user.click(screen.getByRole('button', { name: '「山田太郎」でクリエイターを作る' }));

      expect(mockCreateCreator).toHaveBeenCalledWith({ name: '山田太郎' });
      // 左の一覧のタグ（未対応 → 名前で一致）も変わるので、一覧も取り直す
      await waitFor(() => expect(mockList.mock.calls.length).toBeGreaterThan(listCallsBefore));
      expect(mockRefresh).toHaveBeenCalled();
      await waitFor(() => expect(mockProposals).toHaveBeenLastCalledWith(PLATFORM, 'p1', 77));
    });

    it('作るのに失敗したらエラーを出し、選択は変わらない', async () => {
      mockList.mockResolvedValue({ items: [{ ...A, creator: null, match: null }, B] });
      mockProposals.mockResolvedValue({
        ...proposalsFor('p1', '山田太郎'),
        creator: null,
        match: null
      });
      mockCreateCreator.mockRejectedValue(new Error('名前が長すぎます'));
      const user = renderPage();
      await screen.findByTestId('proposal-card');
      await user.click(screen.getByRole('button', { name: '「山田太郎」でクリエイターを作る' }));
      expect(await screen.findByText('名前が長すぎます')).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: 'クリエイター' })).toHaveTextContent(
        'クリエイターを選ぶ'
      );
    });

    it('プランが無いとき「プランを作る」→ ダイアログ → 保存 → カードにそのプランが入る', async () => {
      let created = false;
      mockProposals.mockImplementation(async (_p, id) => ({
        ...proposalsFor(id, '山田太郎'),
        plans: created
          ? [
              {
                id: 9,
                name: '新プラン',
                tier: 1,
                authorId: 5,
                archived: false,
                contractAmounts: [],
                fee: null,
                currency: null,
                supporting: false
              }
            ]
          : []
      }));
      mockCreatePlan.mockImplementation(async () => {
        created = true;
        return { id: 9, name: '新プラン', tier: 1, authorId: 5 } as never;
      });
      const user = renderPage();
      await screen.findByTestId('proposal-card');
      await user.click(screen.getByRole('button', { name: 'プランを作る' }));

      expect(await screen.findByText('プランを追加')).toBeInTheDocument();
      await user.type(screen.getByPlaceholderText('プラン名'), '新プラン');
      await user.click(screen.getByRole('button', { name: '保存する' }));

      await waitFor(() =>
        expect(mockCreatePlan).toHaveBeenCalledWith({
          name: '新プラン',
          tier: 1,
          authorId: 5,
          description: null
        })
      );
      await waitFor(() => expect(screen.queryByText('プランを追加')).not.toBeInTheDocument());
      await waitFor(() =>
        expect(screen.getByRole('combobox', { name: 'プラン' })).toHaveTextContent('新プラン')
      );
      expect(screen.getByRole('button', { name: '確定' })).toBeEnabled();
    });
  });

  describe('他人の変更の帯', () => {
    it('他人の合図で帯が出て、自分だけの合図では出ない', async () => {
      renderPage();
      await screen.findByRole('option', { name: /サークルみかん/ });
      fireInbox([getClientId()]);
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      fireInbox([null]);
      expect(screen.getByRole('status')).toHaveTextContent('一覧が更新されています');
    });

    it('件数が増えても「新しく N 件」は出さず汎用の文言', async () => {
      renderPage();
      await screen.findByRole('option', { name: /サークルみかん/ });
      mockCounts.mockResolvedValue({ metadata: 3, creators: 20, publishers: 0 });
      fireInbox([null]);
      await act(async () => {});
      expect(screen.getByRole('status')).toHaveTextContent('一覧が更新されています');
    });

    it('「更新」で一覧 API と件数を取り直し、右ペインの選択が残る', async () => {
      const user = renderPage();
      await user.click(await screen.findByRole('option', { name: /サークルみかん/ }));
      await screen.findByRole('heading', { level: 2, name: 'サークルみかん' });
      mockList.mockClear();
      mockCounts.mockClear();

      fireInbox([null]);
      await user.click(screen.getByRole('button', { name: '更新' }));

      await waitFor(() => expect(mockList).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(mockCounts).toHaveBeenCalled());
      await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
      expect(screen.getByRole('heading', { level: 2, name: 'サークルみかん' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: /サークルみかん/ })).toHaveAttribute(
        'aria-selected',
        'true'
      );
    });

    it('「更新」の取り直しに失敗したら帯が戻る（もう一度押せる）', async () => {
      const user = renderPage();
      await screen.findByRole('option', { name: /サークルみかん/ });
      mockList.mockRejectedValueOnce(new Error('通信に失敗しました'));

      fireInbox([null]);
      await user.click(screen.getByRole('button', { name: '更新' }));

      expect(await screen.findByText('通信に失敗しました')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('一覧が更新されています');
      expect(screen.getByRole('button', { name: '更新' })).toBeInTheDocument();
    });

    it('一覧が空（すべて処理済みです）でも帯が出る', async () => {
      mockList.mockResolvedValue({ items: [DONE] });
      renderPage();
      expect(await screen.findByText('すべて処理済みです')).toBeInTheDocument();
      fireInbox([null]);
      expect(screen.getByRole('status')).toBeInTheDocument();
    });
  });
});

describe('同じ人かもしれない組の帯', () => {
  it('届いた人が一覧に居なくても、組があれば帯を出す', async () => {
    mockList.mockResolvedValue({ items: [] });
    const person = (id: number, name: string) => ({
      id,
      name,
      distinguishingText: null,
      iconPath: null,
      usageCount: 0,
      accounts: []
    });
    vi.mocked(api.getSameCreators).mockResolvedValueOnce({
      groups: [
        { reasons: [{ basis: 'link' }], creators: [person(1, 'みずたま'), person(2, '水玉')] }
      ],
      separated: []
    });
    render(
      <MemoryRouter>
        <InboxCreatorsPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('同じ人かもしれない組が 1 組')).toBeInTheDocument();
  });
});
