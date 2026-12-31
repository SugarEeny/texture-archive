import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { resetInboxCountsForTest } from '../utils/inboxCountsStore';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import type { PaymentProposalsResponse } from '../services/api/inboxPaymentsApi';
import { createMockCreatorInboxItem as mk } from '../test-utils/mockCreatorInboxItem';

// 旧決済・プランページの narrow テスト（撤去済み） の主張を、統合したページへ移したもの。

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
    deleteInboxCreator: vi.fn(),
    getInboxCounts: vi.fn().mockResolvedValue({ metadata: 3, creators: 7, publishers: 0 })
  }
}));

vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({ creatorsWithId: [], platforms: [], isLoaded: true, refresh: vi.fn() })
}));

import { api } from '../services/api';
import InboxCreatorsPage from './InboxCreatorsPage';

const mockList = vi.mocked(api.getInboxCreators);
const mockProposals = vi.mocked(api.getPaymentProposals);

const PLATFORM = 'サンプル支援サイト';
const payOnly = (id: string, name: string) =>
  mk({ platformId: 1, platform: PLATFORM, externalId: id, name, plans: null, profile: null });

function proposalsFor(id: string, name: string): PaymentProposalsResponse {
  return {
    platform: PLATFORM,
    payee: { externalId: id, name },
    today: '2026-03-20',
    creator: { id: 5, name },
    match: 'name',
    creatorCandidates: [],
    payments: [
      {
        id: 1,
        platformId: 1,
        platform: PLATFORM,
        paymentId: `${id}-1`,
        paidAt: '2026-01-15T00:00:00.000Z',
        paidDay: '2026-01-15',
        amount: 1000,
        currency: 'JPY',
        payee: { externalId: id, name },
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
    plans: [],
    collectedPlans: []
  };
}

function mockMatchMediaNarrow() {
  const mql = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mql));
}

/** 今の URL と、ブラウザの「戻る」を押すボタン */
function Probe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div data-testid='location-probe'>{`${location.pathname}${location.search}`}</div>
      <button type='button' onClick={() => navigate(-1)}>
        ブラウザで戻る
      </button>
    </>
  );
}

async function renderPage(entry = '/inbox/creators') {
  const utils = render(
    <MemoryRouter initialEntries={[entry]}>
      <InboxCreatorsPage />
      <Probe />
    </MemoryRouter>
  );
  await act(async () => {});
  return { user: userEvent.setup(), ...utils };
}

const probeText = () => screen.getByTestId('location-probe').textContent ?? '';
const region = () => screen.queryByRole('region', { name: 'クリエイターの詳細' });

beforeEach(() => {
  resetInboxCountsForTest();
  vi.clearAllMocks();
  localStorage.clear();
  mockMatchMediaNarrow();
  mockList.mockResolvedValue({
    items: [payOnly('p1', '山田太郎'), payOnly('p2', 'サークル/みかん 工房')]
  });
  mockProposals.mockImplementation(async (_p, id) =>
    proposalsFor(id, id === 'p1' ? '山田太郎' : 'サークル/みかん 工房')
  );
  vi.mocked(api.getInboxCreatorProfile).mockResolvedValue({
    profile: { name: 'x', links: [] },
    master: null,
    rows: []
  } as never);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('InboxCreatorsPage（SP 幅）', () => {
  it('最初は一覧だけで、詳細 region が無く行も自動選択されない', async () => {
    await renderPage();
    await screen.findByRole('option', { name: /山田太郎/ });
    expect(region()).not.toBeInTheDocument();
    for (const opt of screen.getAllByRole('option')) {
      expect(opt).toHaveAttribute('aria-selected', 'false');
    }
    expect(mockProposals).not.toHaveBeenCalled();
  });

  it('行をタップすると ?creator= を push して詳細 region が出て、一覧の包みに inert が付く', async () => {
    const { user, container } = await renderPage();
    await user.click(await screen.findByRole('option', { name: /サークル/ }));
    expect(await screen.findByRole('region', { name: 'クリエイターの詳細' })).toBeInTheDocument();
    // externalId の / や空白は 1 つの値に収まる（`1:` + エンコード済みの p2）
    expect(probeText()).toBe('/inbox/creators?creator=1%3Ap2');
    expect(container.querySelector('[inert]')).not.toBeNull();
    await waitFor(() => expect(mockProposals).toHaveBeenCalledWith(PLATFORM, 'p2', undefined));
  });

  it('詳細にカードと、下端に固定の「この支払先をすべて確定」が出る', async () => {
    const { user } = await renderPage();
    await user.click(await screen.findByRole('option', { name: /山田太郎/ }));
    expect(await screen.findByTestId('proposal-card')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-all-bar')).toHaveClass('sticky', 'bottom-0');
  });

  it('「一覧へ戻る」で region が消え、URL から ?creator= が外れ、その行は選択されたまま', async () => {
    const { user } = await renderPage();
    await user.click(await screen.findByRole('option', { name: /山田太郎/ }));
    await screen.findByRole('region', { name: 'クリエイターの詳細' });

    await user.click(screen.getByRole('button', { name: '一覧へ戻る' }));
    await waitFor(() => expect(region()).not.toBeInTheDocument());
    expect(probeText()).toBe('/inbox/creators');
    expect(screen.getByRole('option', { name: /山田太郎/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('ブラウザの戻る（履歴を戻す）でも詳細が閉じる', async () => {
    const { user } = await renderPage();
    await user.click(await screen.findByRole('option', { name: /山田太郎/ }));
    await screen.findByRole('region', { name: 'クリエイターの詳細' });
    await user.click(screen.getByRole('button', { name: 'ブラウザで戻る' }));
    await waitFor(() => expect(region()).not.toBeInTheDocument());
  });

  it('?creator= で直接入ると、読み込み後に詳細が開く', async () => {
    await renderPage('/inbox/creators?creator=1%3Ap2');
    expect(await screen.findByRole('region', { name: 'クリエイターの詳細' })).toBeInTheDocument();
    await waitFor(() => expect(mockProposals).toHaveBeenCalledWith(PLATFORM, 'p2', undefined));
  });

  it('詳細から削除してその人が一覧から消えたら、一覧へ戻る', async () => {
    const only = mk({ platformId: 1, externalId: 'p1', name: '山田太郎', payments: null });
    mockList.mockResolvedValueOnce({ items: [only, payOnly('p2', '別の人')] });
    mockList.mockResolvedValue({ items: [payOnly('p2', '別の人')] });
    vi.mocked(api.deleteInboxCreator).mockResolvedValue({} as never);
    const { user } = await renderPage();
    await user.click(await screen.findByRole('option', { name: /山田太郎/ }));
    await screen.findByRole('region', { name: 'クリエイターの詳細' });

    await user.click(screen.getByRole('button', { name: '届いたプラン・プロフィールを削除' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: '削除' }));

    await waitFor(() => expect(region()).not.toBeInTheDocument());
    expect(api.deleteInboxCreator).toHaveBeenCalledWith({ platformId: 1, externalId: 'p1' });
    await waitFor(() => expect(probeText()).toBe('/inbox/creators'));
  });

  it('詳細を開いた直リンクから「一覧へ戻る」でも URL が剥がれて一覧に戻る', async () => {
    const { user } = await renderPage('/inbox/creators?creator=1%3Ap1');
    await screen.findByRole('region', { name: 'クリエイターの詳細' });
    await user.click(screen.getByRole('button', { name: '一覧へ戻る' }));
    await waitFor(() => expect(region()).not.toBeInTheDocument());
    expect(probeText()).toBe('/inbox/creators');
  });

  it('未処理の種類のチップ（compact）を別の行に出し、キャプションの右端に未処理の人数を出す', async () => {
    await renderPage();
    await screen.findByRole('option', { name: /山田太郎/ });
    expect(screen.getAllByRole('group', { name: '未処理の種類' })).toHaveLength(2);
    expect(screen.getAllByText('未処理 2 人').length).toBeGreaterThan(0);
  });

  it('SP の詳細の確定の帯は下端に固定', async () => {
    mockList.mockResolvedValue({
      items: [
        mk({
          platformId: 1,
          platform: PLATFORM,
          externalId: 'pl1',
          name: 'おにはり',
          payments: null,
          profile: null,
          creator: { id: 7, name: '鬼針草' },
          match: 'remembered'
        })
      ]
    });
    const { user } = await renderPage();
    await user.click(await screen.findByRole('option', { name: /おにはり/ }));
    expect(await screen.findByTestId('plan-confirm-bar')).toHaveClass('sticky', 'bottom-0');
  });
});
