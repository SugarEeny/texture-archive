import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { SubscriptionContractsTab } from './SubscriptionContractsTab';
import { useSubscriptionContracts } from '@/hooks/useSubscriptionContracts';
import { useSubscriptionPlans } from '@/hooks/useSubscriptionPlans';
import { usePlatforms } from '@/hooks/usePlatforms';
import type { SubscriptionContract } from '@/services/api';

vi.mock('@/hooks/useSubscriptionContracts');
vi.mock('@/hooks/useSubscriptionPlans');
vi.mock('@/hooks/usePlatforms');
// 見出しの入口の件数（本物は API を叩く）
vi.mock('@/hooks/inbox/payments/usePendingPaymentCount', () => ({
  usePendingPaymentCount: () => ({ count: 25, reload: vi.fn() })
}));
vi.mock('@/contexts/useMasterData', () => ({
  useMasterData: () => ({
    isLoaded: true,
    contentTypes: [],
    archiveTypes: [],
    archiveTypeAssignments: [],
    maturityRatings: [],
    creatorTypes: [],
    platforms: [],
    creatorsWithId: [
      { id: 10, name: '作者A', distinguishingText: null },
      // 同名別人。区別用テキストを添えないと選択肢・一覧で見分けられない
      { id: 11, name: '山田太郎', distinguishingText: 'イラストレーター' },
      { id: 12, name: '山田太郎', distinguishingText: '声優' }
    ]
  })
}));

const mockContracts: SubscriptionContract[] = [
  {
    id: 1,
    targetKind: 'plan',
    targetId: 3,
    targetName: '作者A / プレミアム',
    planId: 3,
    platformId: null,
    planArchived: false,
    amount: 500,
    currency: 'JPY',
    baseAmount: 500,
    baseCurrency: 'JPY',
    cycle: 'monthly',
    startedAt: '2026-03-01',
    endedAt: null,
    note: null,
    source: 'manual',
    externalRef: null,
    paymentCount: 0
  },
  {
    id: 2,
    targetKind: 'platform',
    targetId: 7,
    targetName: 'サンプルサブスクA',
    planId: null,
    platformId: 7,
    planArchived: false,
    amount: 980,
    currency: 'JPY',
    baseAmount: 980,
    baseCurrency: 'JPY',
    cycle: 'monthly',
    startedAt: '2025-01-01',
    endedAt: '2025-12-31',
    note: null,
    source: 'manual',
    externalRef: null,
    paymentCount: 0
  }
];

const deleteContract = vi.fn();
const mockHook = {
  contracts: mockContracts,
  isLoading: false,
  error: null as string | null,
  createContract: vi.fn(),
  updateContract: vi.fn(),
  deleteContract
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useSubscriptionContracts).mockReturnValue(mockHook);
  vi.mocked(useSubscriptionPlans).mockReturnValue({
    plans: [
      {
        id: 3,
        name: 'プレミアム',
        tier: 1,
        authorId: 10,
        archivedAt: null,
        usageCount: 2,
        platformIds: [],
        bannerPath: null,
        description: null
      }
    ],
    isLoading: false,
    createPlan: vi.fn(),
    updatePlan: vi.fn(),
    deletePlan: vi.fn(),
    archivePlan: vi.fn()
  });
  vi.mocked(usePlatforms).mockReturnValue({
    platforms: [
      {
        id: 7,
        name: 'サンプルサブスクA',
        type: 'subscription',
        iconPath: null,
        domains: [],
        aliases: [],
        billingPeriod: 'rolling',
        provisional: false,
        sourceName: null,
        usageCount: 3
      }
    ],
    isLoading: false,
    refresh: vi.fn(),
    createPlatform: vi.fn(),
    updatePlatform: vi.fn(),
    deletePlatform: vi.fn()
  });
});

function getItemByName(name: string) {
  return screen.getByText(name).closest('[role="listitem"]') as HTMLElement;
}

/** 行そのものが 1 つのボタン（押すと編集ダイアログが開く） */
function getRowButton(name: string) {
  return within(getItemByName(name)).getByRole('button');
}

/** 編集ダイアログ（削除確認が重なっていない間はダイアログは 1 つ） */
function getEditDialog() {
  return screen.getByText('契約を編集').closest('[role="dialog"]') as HTMLElement;
}

function getConfirmDialog() {
  return screen.getByText('削除の確認').closest('[role="dialog"]') as HTMLElement;
}

async function renderTab() {
  await act(async () => {
    render(
      <MemoryRouter>
        <SubscriptionContractsTab />
      </MemoryRouter>
    );
  });
  return userEvent.setup();
}

describe('SubscriptionContractsTab', () => {
  it('見出しに「決済から取り込む（件数）」の入口を出す', async () => {
    await renderTab();
    expect(screen.getByRole('link', { name: '決済から取り込む（25）' })).toHaveAttribute(
      'href',
      '/inbox/creators'
    );
  });

  it('isLoading=true のときスピナーが表示される', async () => {
    vi.mocked(useSubscriptionContracts).mockReturnValue({
      ...mockHook,
      isLoading: true,
      contracts: []
    });
    await act(async () => {
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    });
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('契約一覧が表示される', async () => {
    await act(async () => {
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    });
    expect(screen.getByText(/作者A \/ プレミアム/)).toBeInTheDocument();
    expect(screen.getByText(/サンプルサブスクA/)).toBeInTheDocument();
  });

  it('継続中と終了が区別できる', async () => {
    await act(async () => {
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    });
    expect(screen.getByText('継続中')).toBeInTheDocument();
    expect(screen.getByText('終了')).toBeInTheDocument();
  });

  it('対象名で絞り込める', async () => {
    await act(async () => {
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    });
    await userEvent.type(screen.getByPlaceholderText(/絞り込み/), 'サブスク');
    expect(screen.getByText(/サンプルサブスクA/)).toBeInTheDocument();
    expect(screen.queryByText(/作者A \/ プレミアム/)).not.toBeInTheDocument();
  });

  it('追加ボタンでモーダルが開く', async () => {
    await act(async () => {
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    });
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('契約を追加')).toBeInTheDocument();
  });

  it('行をクリックすると編集モーダルが開き、その行の ID が出る', async () => {
    const user = await renderTab();
    await user.click(getRowButton('作者A / プレミアム'));
    expect(screen.getByText('契約を編集')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ID 1 をコピー' })).toBeInTheDocument();
  });

  it('検索欄に ID を入れると、その ID の行だけが残る', async () => {
    await renderTab();
    await userEvent.type(screen.getByPlaceholderText('キーワード・ID で絞り込み'), '2');
    expect(getRowButton('サンプルサブスクA')).toBeInTheDocument();
    expect(screen.queryByText('作者A / プレミアム')).not.toBeInTheDocument();
  });

  it('一覧の行に「編集」「削除」ボタンは出ない（行が 1 つのボタン）', async () => {
    await renderTab();
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(within(getItemByName('作者A / プレミアム')).getAllByRole('button')).toHaveLength(1);
  });

  // 非 admin は GET も 403。0件と見分けが付かないと「消えた」と読まれる
  it('取得に失敗したら理由を表示する', async () => {
    vi.mocked(useSubscriptionContracts).mockReturnValue({
      ...mockHook,
      contracts: [],
      error: 'この操作には管理者権限が必要です'
    });
    await act(async () => {
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    });
    expect(screen.getByText('この操作には管理者権限が必要です')).toBeInTheDocument();
  });

  it('外側コンテナが safe-area フラッシュクラスを持つ', () => {
    const { container } = render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    expect(container.firstElementChild?.className ?? '').toContain('safe-area-inset-left');
  });
});

describe('SubscriptionContractsTab（ダイアログ内の削除）', () => {
  async function openDeleteConfirm(user: Awaited<ReturnType<typeof renderTab>>) {
    await user.click(getRowButton('作者A / プレミアム'));
    await user.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
  }

  it('追加モーダルには削除ボタンが出ない（削除する対象が無い）', async () => {
    const user = await renderTab();
    await user.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('契約を追加')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  // 契約は他エンティティから参照されないので使用件数のゲートは無い
  it('編集ダイアログの削除は常に有効で、理由の文は出ない', async () => {
    const user = await renderTab();
    await user.click(getRowButton('作者A / プレミアム'));
    expect(within(getEditDialog()).getByRole('button', { name: '削除' })).toBeEnabled();
    expect(within(getEditDialog()).queryByText(/削除できません/)).toBeNull();
  });

  // ゴミ箱も履歴も無いので、消すと過去の月次グラフが黙って書き換わる
  it('削除確認は編集の上に重なり、過去の支出集計が変わることを明記する。編集は開いたまま', async () => {
    const user = await renderTab();
    await openDeleteConfirm(user);
    expect(within(getConfirmDialog()).getByText(/過去の支出集計も変わります/)).toBeInTheDocument();
    expect(within(getConfirmDialog()).getByText(/「作者A \/ プレミアム」/)).toBeInTheDocument();
    expect(screen.getByText('契約を編集')).toBeInTheDocument();
    expect(deleteContract).not.toHaveBeenCalled();
  });

  describe('決済から取り込んだ契約の削除確認', () => {
    const original = { ...mockContracts[0] };
    afterEach(() => {
      Object.assign(mockContracts[0], original);
    });

    it('source=inbox で決済が結ばれていれば、件数入りの注記を出す', async () => {
      Object.assign(mockContracts[0], { source: 'inbox', paymentCount: 5 });
      const user = await renderTab();
      await openDeleteConfirm(user);
      expect(
        within(getConfirmDialog()).getByText(
          '決済から取り込んだ契約です。元の決済 5 件は「未取り込み」に戻り、決済の取り込みにもう一度出ます。'
        )
      ).toBeInTheDocument();
    });

    it('手入力の契約では注記を出さない', async () => {
      const user = await renderTab();
      await openDeleteConfirm(user);
      expect(within(getConfirmDialog()).queryByText(/決済から取り込んだ契約です/)).toBeNull();
    });

    it('source=inbox でも決済が 0 件なら出さない', async () => {
      Object.assign(mockContracts[0], { source: 'inbox', paymentCount: 0 });
      const user = await renderTab();
      await openDeleteConfirm(user);
      expect(within(getConfirmDialog()).queryByText(/決済から取り込んだ契約です/)).toBeNull();
    });
  });

  it('確認で「削除する」を押すと deleteContract が呼ばれ、確認も編集も閉じる', async () => {
    const user = await renderTab();
    await openDeleteConfirm(user);
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(deleteContract).toHaveBeenCalledWith(1);
    await waitFor(() => expect(screen.queryByText('契約を編集')).not.toBeInTheDocument());
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('確認で Escape を押すと確認だけ閉じ、編集は開いたまま入力も残る', async () => {
    const user = await renderTab();
    await user.click(getRowButton('作者A / プレミアム'));
    await user.type(screen.getByPlaceholderText('任意'), 'メモ追記');
    await user.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    expect(screen.getByText('削除の確認')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(screen.getByText('契約を編集')).toBeInTheDocument();
    expect(screen.getByDisplayValue('メモ追記')).toBeInTheDocument();
    expect(deleteContract).not.toHaveBeenCalled();
  });

  it('削除に失敗したら、編集ダイアログの中にエラーを出して開いたままにする', async () => {
    deleteContract.mockRejectedValueOnce(new Error('契約を削除できませんでした'));
    const user = await renderTab();
    await openDeleteConfirm(user);
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    const alert = await within(getEditDialog()).findByRole('alert');
    expect(alert).toHaveTextContent('契約を削除できませんでした');
    expect(screen.getByText('契約を編集')).toBeInTheDocument();
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('Error 以外で失敗したら「削除に失敗しました」を出す', async () => {
    deleteContract.mockRejectedValueOnce('boom');
    const user = await renderTab();
    await openDeleteConfirm(user);
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '削除に失敗しました'
    );
  });

  it('失敗の後に閉じて開き直したとき、前のエラーは残らない', async () => {
    deleteContract.mockRejectedValueOnce(new Error('失敗した'));
    const user = await renderTab();
    await openDeleteConfirm(user);
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    await within(getEditDialog()).findByRole('alert');

    await user.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText('契約を編集')).not.toBeInTheDocument());
    await user.click(getRowButton('作者A / プレミアム'));
    expect(within(getEditDialog()).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('SubscriptionContractsTab（同名別人の作者）', () => {
  it('契約対象のプランの選択肢で、作者名に区別用テキストを添える', async () => {
    vi.mocked(useSubscriptionPlans).mockReturnValue({
      plans: [
        {
          id: 3,
          name: 'ファンクラブ',
          tier: 1,
          authorId: 11,
          archivedAt: null,
          usageCount: 0,
          platformIds: [],
          bannerPath: null,
          description: null
        },
        {
          id: 4,
          name: 'ファンクラブ',
          tier: 1,
          authorId: 12,
          archivedAt: null,
          usageCount: 0,
          platformIds: [],
          bannerPath: null,
          description: null
        }
      ],
      isLoading: false,
      createPlan: vi.fn(),
      updatePlan: vi.fn(),
      deletePlan: vi.fn(),
      archivePlan: vi.fn()
    });
    await act(async () => {
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    });
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.click(screen.getAllByRole('combobox')[0]);
    expect(
      await screen.findByRole('option', {
        name: 'プラン: 山田太郎（イラストレーター） / ファンクラブ'
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'プラン: 山田太郎（声優） / ファンクラブ' })
    ).toBeInTheDocument();
  });
});

describe('SubscriptionContractsTab（ドロワーの絞り込み）', () => {
  it('ドロワーでプラットフォームを選ぶと一覧が絞れてチップが出る。× で戻る', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    });

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(screen.getByRole('button', { name: 'サンプルサブスクA' }));

    expect(screen.queryByText(/作者A \/ プレミアム/)).not.toBeInTheDocument();

    // ヘッダー下のチップはドロワーの外側にあり、開いている間の外側クリックは
    // capture で握り潰される仕様（MasterFilterButton）。先にドロワーを閉じる
    await user.keyboard('{Escape}');
    expect(screen.getByText('プラットフォーム: サンプルサブスクA')).toBeInTheDocument();
    expect(screen.getByText('サンプルサブスクA')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: '「プラットフォーム: サンプルサブスクA」を外す' })
    );
    expect(screen.getByText(/作者A \/ プレミアム/)).toBeInTheDocument();
  });

  it('件数が "shown / total件" で表示される', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    });
    expect(screen.getByText('2件')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(screen.getByRole('button', { name: 'サンプルサブスクA' }));
    expect(screen.getByText('1 / 2件')).toBeInTheDocument();
  });

  it('条件に一致する行が無いとき「条件に一致するデータがありません」を表示する', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter });
    });

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    // どちらの契約も月額なので単発を選ぶと 0 件になる
    const cycleGroup = screen.getByRole('radiogroup', { name: '周期' });
    await user.click(within(cycleGroup).getByRole('radio', { name: '単発' }));

    expect(screen.getByText('条件に一致するデータがありません')).toBeInTheDocument();
  });

  it('ドロワーを開いている間だけ一覧を左へ寄せる（一覧の列のクラスは変わらない）', async () => {
    const user = userEvent.setup();
    const { container } = await act(async () =>
      render(<SubscriptionContractsTab />, { wrapper: MemoryRouter })
    );
    const root = container.firstElementChild as HTMLElement;
    const content = root.firstElementChild as HTMLElement;
    const contentClass = content.className;
    expect(contentClass).toContain('shrink-0');
    expect(root.className).not.toContain('lg:after:basis-110');

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    expect(root.className).toContain('lg:after:basis-110');
    expect(content.className).toBe(contentClass);

    await user.keyboard('{Escape}');
    expect(root.className).not.toContain('lg:after:basis-110');
  });
});
