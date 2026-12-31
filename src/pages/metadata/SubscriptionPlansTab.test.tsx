import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SubscriptionPlansTab } from './SubscriptionPlansTab';
import { useSubscriptionPlans } from '@/hooks/useSubscriptionPlans';
import { usePlatforms } from '@/hooks/usePlatforms';
import type { PlatformWithUsage, SubscriptionPlanWithUsage } from '@/services/api';
import { ApiError } from '@/services/apiFetch';

vi.mock('@/hooks/useSubscriptionPlans');
vi.mock('@/hooks/usePlatforms');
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

const mockPlatforms: PlatformWithUsage[] = [
  {
    id: 100,
    name: 'DLsite',
    type: 'subscription',
    iconPath: null,
    domains: [],
    aliases: [],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 0
  },
  {
    id: 200,
    name: 'Fantia',
    type: 'subscription',
    iconPath: null,
    domains: [],
    aliases: [],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 0
  }
];

const mockPlans: SubscriptionPlanWithUsage[] = [
  {
    id: 1,
    name: 'プレミアム',
    tier: 1,
    authorId: 10,
    archivedAt: null,
    usageCount: 5,
    platformIds: [100],
    bannerPath: null,
    description: null
  },
  {
    id: 2,
    name: 'スタンダード',
    tier: 2,
    authorId: 10,
    archivedAt: '2024-01-01T00:00:00Z',
    usageCount: 0,
    platformIds: [200],
    bannerPath: null,
    description: null
  }
];

const archivePlan = vi.fn();
const mockHook = {
  plans: mockPlans,
  isLoading: false,
  createPlan: vi.fn(),
  updatePlan: vi.fn(),
  deletePlan: vi.fn(),
  archivePlan
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useSubscriptionPlans).mockReturnValue(mockHook);
  vi.mocked(usePlatforms).mockReturnValue({
    platforms: mockPlatforms,
    isLoading: false,
    createPlatform: vi.fn(),
    updatePlatform: vi.fn(),
    deletePlatform: vi.fn(),
    refresh: vi.fn()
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
  return screen.getByText('プランを編集').closest('[role="dialog"]') as HTMLElement;
}

function getConfirmDialog() {
  return screen.getByText('削除の確認').closest('[role="dialog"]') as HTMLElement;
}

// 編集ダイアログの「⋯」は Radix の DropdownMenu。pointer-events の検査に引っかかるので既存のメニューのテストと同じ設定にする
const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

describe('SubscriptionPlansTab', () => {
  it('isLoading=true のときスピナーが表示される', async () => {
    vi.mocked(useSubscriptionPlans).mockReturnValue({ ...mockHook, isLoading: true, plans: [] });
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('isLoading=true のとき「データがありません」が表示されない', async () => {
    vi.mocked(useSubscriptionPlans).mockReturnValue({ ...mockHook, isLoading: true, plans: [] });
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(screen.queryByText('データがありません')).not.toBeInTheDocument();
  });

  it('isLoading=false かつデータあり のときスピナーが表示されない', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(screen.queryByTestId('loading-spinner')).not.toBeInTheDocument();
  });

  it('プラン一覧が表示される', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(screen.getByText('プレミアム')).toBeInTheDocument();
    expect(screen.getByText('スタンダード')).toBeInTheDocument();
  });

  it('Tier 番号がタイトルに表示される', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(screen.getByText('Tier 1')).toBeInTheDocument();
    expect(screen.getByText('Tier 2')).toBeInTheDocument();
  });

  it('archivedAt がある行に廃止済みバッジが表示される', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(screen.getByText('廃止済み')).toBeInTheDocument();
  });

  it('archivedAt が null の行に「有効」バッジが表示される', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(screen.getByText('有効')).toBeInTheDocument();
  });

  it('一覧には廃止にするボタンが表示されない', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(screen.queryByRole('button', { name: '廃止にする' })).not.toBeInTheDocument();
  });

  it('追加ボタンでモーダルが開く', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('プランを追加')).toBeInTheDocument();
  });

  it('作者名が表示される', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(screen.getAllByText(/作者A/)).toHaveLength(2);
  });

  it('行をクリックすると編集モーダルが開き、その行の ID が出る', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    await userEvent.click(getRowButton('プレミアム'));
    expect(screen.getByText('プランを編集')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ID 1 をコピー' })).toBeInTheDocument();
  });

  it('検索欄に ID を入れると、その ID の行だけが残る', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    await userEvent.type(screen.getByPlaceholderText('キーワード・ID で絞り込み'), '2');
    expect(getRowButton('スタンダード')).toBeInTheDocument();
    expect(screen.queryByText('プレミアム')).not.toBeInTheDocument();
  });

  it('一覧の行に「編集」「削除」ボタンは出ない（行が 1 つのボタン）', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(within(getItemByName('プレミアム')).getAllByRole('button')).toHaveLength(1);
  });

  it('外側コンテナが safe-area フラッシュクラスを持つ', () => {
    const { container } = render(<SubscriptionPlansTab />);
    expect(container.firstElementChild?.className ?? '').toContain('safe-area-inset-left');
  });
});

describe('SubscriptionPlansTab（同名別人の作者）', () => {
  it('一覧の行の作者名に区別用テキストを添える', async () => {
    vi.mocked(useSubscriptionPlans).mockReturnValue({
      ...mockHook,
      plans: [
        {
          id: 3,
          name: 'ベーシック',
          tier: 1,
          authorId: 12,
          archivedAt: null,
          usageCount: 0,
          platformIds: [],
          bannerPath: null,
          description: null
        }
      ]
    });
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    expect(within(getItemByName('ベーシック')).getByText(/山田太郎（声優）/)).toBeInTheDocument();
  });

  it('作者の選択肢に同名別人が区別用テキスト付きで 1 人ずつ並ぶ', async () => {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.click(screen.getByRole('combobox'));
    expect(
      await screen.findByRole('option', { name: '山田太郎（イラストレーター）' })
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '山田太郎（声優）' })).toBeInTheDocument();
  });
});

describe('SubscriptionPlansTab（バナー画像の枠）', () => {
  it('バナーありの行にも無しの行にも、行頭に枠が出る', async () => {
    vi.mocked(useSubscriptionPlans).mockReturnValue({
      ...mockHook,
      plans: [
        { ...mockPlans[0], bannerPath: 'subscription-plans/1/banner-0123456789ab.png' },
        { ...mockPlans[1], bannerPath: null }
      ]
    });
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });

    const withBanner = getItemByName('プレミアム');
    expect(within(withBanner).getByTestId('plan-banner-thumb')).toBeInTheDocument();
    expect(withBanner.querySelector('img')).toHaveAttribute(
      'src',
      '/api/media/subscription-plans/1/banner?v=banner-0123456789ab.png'
    );

    const withoutBanner = getItemByName('スタンダード');
    expect(within(withoutBanner).getByTestId('plan-banner-thumb')).toBeInTheDocument();
    expect(within(withoutBanner).getByTestId('plan-banner-placeholder')).toBeInTheDocument();
    expect(withoutBanner.querySelector('img')).toBeNull();
  });
});

describe('SubscriptionPlansTab（バナー画像の設定）', () => {
  const REGISTERED_PATH = 'subscription-plans/1/banner-0123456789ab.png';

  function png(name = 'banner.png') {
    return new File(['dummy'], name, { type: 'image/png' });
  }

  async function renderTab(bannerPath: string | null = null) {
    vi.mocked(useSubscriptionPlans).mockReturnValue({
      ...mockHook,
      plans: [{ ...mockPlans[0], bannerPath }, mockPlans[1]]
    });
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
  }

  async function openEdit() {
    await userEvent.click(getRowButton('プレミアム'));
  }

  function chooseFile(file: File) {
    fireEvent.change(screen.getByTestId('banner-file-input'), { target: { files: [file] } });
  }

  it('編集を開くと、一覧の現在のバナーが（?v= 付きで）フォームのプレビューに出る', async () => {
    await renderTab(REGISTERED_PATH);
    await openEdit();
    expect(screen.getByRole('img', { name: 'バナー画像のプレビュー' })).toHaveAttribute(
      'src',
      '/api/media/subscription-plans/1/banner?v=banner-0123456789ab.png'
    );
  });

  it('編集でバナーを選んで保存すると updatePlan に banner: set が渡る', async () => {
    await renderTab();
    await openEdit();
    const file = png();
    chooseFile(file);
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(mockHook.updatePlan).toHaveBeenCalledExactlyOnceWith(
      1,
      { name: 'プレミアム', tier: 1, authorId: 10, description: null },
      { kind: 'set', file }
    );
    // 成功したらダイアログを閉じる
    await waitFor(() => expect(screen.queryByText('プランを編集')).not.toBeInTheDocument());
  });

  it('編集で登録済みのバナーをクリアして保存すると updatePlan に banner: clear が渡る', async () => {
    await renderTab(REGISTERED_PATH);
    await openEdit();
    await userEvent.click(screen.getByRole('button', { name: 'クリア' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(mockHook.updatePlan).toHaveBeenCalledExactlyOnceWith(
      1,
      { name: 'プレミアム', tier: 1, authorId: 10, description: null },
      { kind: 'clear' }
    );
  });

  it('バナーに触らずに保存したときは banner を渡さない', async () => {
    await renderTab(REGISTERED_PATH);
    await openEdit();
    const nameInput = screen.getByDisplayValue('プレミアム');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, 'プレミアム改');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(mockHook.updatePlan).toHaveBeenCalledExactlyOnceWith(
      1,
      { name: 'プレミアム改', tier: 1, authorId: 10, description: null },
      undefined
    );
  });

  it('追加でバナーを選んで保存すると createPlan に banner: set が渡る', async () => {
    await renderTab();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.type(screen.getByPlaceholderText('プラン名'), '新プラン');
    await userEvent.type(screen.getByPlaceholderText('1'), '3');
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(await screen.findByRole('option', { name: '作者A' }));
    const file = png('new.png');
    chooseFile(file);
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(mockHook.createPlan).toHaveBeenCalledExactlyOnceWith(
      { name: '新プラン', tier: 3, authorId: 10, description: null },
      { kind: 'set', file }
    );
    await waitFor(() => expect(screen.queryByText('プランを追加')).not.toBeInTheDocument());
  });

  it('バナーを選ばずに追加したときは banner を渡さない', async () => {
    await renderTab();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.type(screen.getByPlaceholderText('プラン名'), '新プラン');
    await userEvent.type(screen.getByPlaceholderText('1'), '3');
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(await screen.findByRole('option', { name: '作者A' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(mockHook.createPlan).toHaveBeenCalledExactlyOnceWith(
      { name: '新プラン', tier: 3, authorId: 10, description: null },
      undefined
    );
  });

  it('画像の保存に失敗した（updatePlan が ApiError を投げた）ら、文言を出してダイアログを開いたままにする', async () => {
    mockHook.updatePlan.mockRejectedValueOnce(new ApiError(400, 'SVG は受け付けられません'));
    await renderTab();
    await openEdit();
    chooseFile(png());
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('SVG は受け付けられません');
    expect(screen.getByText('プランを編集')).toBeInTheDocument();
  });
});

describe('SubscriptionPlansTab（編集ダイアログの「⋯」）', () => {
  async function renderTab() {
    await act(async () => {
      render(<SubscriptionPlansTab />);
    });
  }

  /** 行を押して編集ダイアログを開き、「⋯」メニューを開く */
  async function openMenu(user: ReturnType<typeof setupUser>, name: string) {
    await user.click(getRowButton(name));
    await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
  }

  it('追加モーダルには「⋯」も削除も出ない（操作する対象が無い）', async () => {
    await renderTab();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('プランを追加')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('編集ダイアログの左に「⋯」が出て、廃止・削除のボタンは直置きされない', async () => {
    await renderTab();
    await userEvent.click(getRowButton('プレミアム'));
    const dialog = within(getEditDialog());
    expect(dialog.getByRole('button', { name: 'その他の操作' })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: '廃止にする' })).not.toBeInTheDocument();
  });

  it('有効なプランのメニューは「廃止にする」と、区切り線の下の「削除」', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'プレミアム');
    const archive = await screen.findByRole('menuitem', { name: '廃止にする' });
    const del = screen.getByRole('menuitem', { name: /削除/ });
    const separator = screen.getByRole('separator');
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(archive, separator)).toBe(true);
    expect(follows(separator, del)).toBe(true);
    expect(archive.querySelector('svg')).not.toBeNull();
    expect(screen.queryByRole('menuitem', { name: '復活させる' })).not.toBeInTheDocument();
  });

  it('廃止済みのプランのメニューは「復活させる」', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'スタンダード');
    expect(await screen.findByRole('menuitem', { name: '復活させる' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: '廃止にする' })).not.toBeInTheDocument();
  });

  it('「廃止にする」を選ぶと archivePlan がそのプランで呼ばれ、編集ダイアログが閉じる', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'プレミアム');
    await user.click(await screen.findByRole('menuitem', { name: '廃止にする' }));
    expect(archivePlan).toHaveBeenCalledExactlyOnceWith(1);
    await waitFor(() => expect(screen.queryByText('プランを編集')).not.toBeInTheDocument());
  });

  it('「復活させる」を選ぶと archivePlan が呼ばれ、編集ダイアログが閉じる', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'スタンダード');
    await user.click(await screen.findByRole('menuitem', { name: '復活させる' }));
    expect(archivePlan).toHaveBeenCalledExactlyOnceWith(2);
    await waitFor(() => expect(screen.queryByText('プランを編集')).not.toBeInTheDocument());
  });

  it('廃止に失敗したら、編集ダイアログの中にエラーを出して開いたままにする', async () => {
    archivePlan.mockRejectedValueOnce(new Error('廃止できませんでした'));
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'プレミアム');
    await user.click(await screen.findByRole('menuitem', { name: '廃止にする' }));
    const alert = await within(getEditDialog()).findByRole('alert');
    expect(alert).toHaveTextContent('廃止できませんでした');
    expect(screen.getByText('プランを編集')).toBeInTheDocument();
  });

  it('Error 以外の失敗は、操作に応じた既定の文言を出す（廃止 / 復活）', async () => {
    archivePlan.mockRejectedValueOnce('boom');
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'プレミアム');
    await user.click(await screen.findByRole('menuitem', { name: '廃止にする' }));
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '廃止に失敗しました'
    );

    await user.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText('プランを編集')).not.toBeInTheDocument());
    archivePlan.mockRejectedValueOnce('boom');
    await openMenu(user, 'スタンダード');
    await user.click(await screen.findByRole('menuitem', { name: '復活させる' }));
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '復活に失敗しました'
    );
  });

  it('廃止の失敗の後に閉じて開き直したとき、前のエラーは残らない', async () => {
    archivePlan.mockRejectedValueOnce(new Error('失敗した'));
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'プレミアム');
    await user.click(await screen.findByRole('menuitem', { name: '廃止にする' }));
    await within(getEditDialog()).findByRole('alert');

    await user.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText('プランを編集')).not.toBeInTheDocument());
    await user.click(getRowButton('プレミアム'));
    expect(within(getEditDialog()).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('使用中のプランは、削除が aria-disabled で理由の文が項目の中に出て、選んでも確認は開かない', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'プレミアム');
    const del = await screen.findByRole('menuitem', { name: /削除/ });
    expect(del).toHaveAttribute('aria-disabled', 'true');
    expect(within(del).getByText('5件の作品で使用中のため削除できません')).toBeInTheDocument();
    await user.click(del);
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
    expect(mockHook.deletePlan).not.toHaveBeenCalled();
  });

  it('未使用のプランは、メニューの削除が有効', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'スタンダード');
    const del = await screen.findByRole('menuitem', { name: '削除' });
    expect(del).not.toHaveAttribute('aria-disabled');
  });

  it('メニューの削除 → 確認は編集ダイアログの上に重なり、編集は開いたまま', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'スタンダード');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    expect(within(getConfirmDialog()).getByText('「スタンダード」')).toBeInTheDocument();
    expect(screen.getByText('プランを編集')).toBeInTheDocument();
    expect(mockHook.deletePlan).not.toHaveBeenCalled();
  });

  it('確認で「削除する」を押すと deletePlan が呼ばれ、確認も編集も閉じる', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'スタンダード');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(mockHook.deletePlan).toHaveBeenCalledWith(2);
    await waitFor(() => expect(screen.queryByText('プランを編集')).not.toBeInTheDocument());
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('確認で Escape を押すと確認だけ閉じ、編集は開いたまま入力も残る', async () => {
    const user = setupUser();
    await renderTab();
    await user.click(getRowButton('スタンダード'));
    await user.type(screen.getByDisplayValue('スタンダード'), '2');
    await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    expect(screen.getByText('削除の確認')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(screen.getByText('プランを編集')).toBeInTheDocument();
    expect(screen.getByDisplayValue('スタンダード2')).toBeInTheDocument();
    expect(mockHook.deletePlan).not.toHaveBeenCalled();
  });

  it('削除に失敗したら、編集ダイアログの中にエラーを出して開いたままにする', async () => {
    mockHook.deletePlan.mockRejectedValueOnce(new Error('削除できませんでした'));
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'スタンダード');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    const alert = await within(getEditDialog()).findByRole('alert');
    expect(alert).toHaveTextContent('削除できませんでした');
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });
});

describe('SubscriptionPlansTab（ドロワーの絞り込み）', () => {
  async function renderTab() {
    let container!: HTMLElement;
    await act(async () => {
      container = render(<SubscriptionPlansTab />).container;
    });
    return container;
  }

  it('作品のプラットフォームを選ぶと一覧が絞れてチップが出る。× で戻る', async () => {
    const user = userEvent.setup();
    await renderTab();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(screen.getByRole('button', { name: 'DLsite' }));

    expect(screen.getByText('プレミアム')).toBeInTheDocument();
    expect(screen.queryByText('スタンダード')).not.toBeInTheDocument();

    // ヘッダー下のチップはドロワーの外側にあり、開いている間の外側クリックは
    // capture で握り潰される仕様（MasterFilterButton）。先にドロワーを閉じる
    await user.keyboard('{Escape}');
    expect(screen.getByText('作品のプラットフォーム: DLsite')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: '「作品のプラットフォーム: DLsite」を外す' })
    );
    expect(screen.getByText('スタンダード')).toBeInTheDocument();
  });

  it('件数が "shown / total件" で表示される', async () => {
    const user = userEvent.setup();
    await renderTab();
    expect(screen.getByText('2件')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(screen.getByRole('button', { name: 'DLsite' }));
    expect(screen.getByText('1 / 2件')).toBeInTheDocument();
  });

  it('条件に一致する行が無いとき「条件に一致するデータがありません」を表示する', async () => {
    const user = userEvent.setup();
    await renderTab();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    // DLsite = プレミアムのみ一致・廃止済み = スタンダードのみ一致（AND で 0 件になる）
    await user.click(screen.getByRole('button', { name: 'DLsite' }));
    const statusGroup = screen.getByRole('radiogroup', { name: '状態' });
    await user.click(within(statusGroup).getByRole('radio', { name: '廃止済み' }));

    expect(screen.getByText('条件に一致するデータがありません')).toBeInTheDocument();
  });

  it('ドロワーを開いている間だけ一覧を左へ寄せる（一覧の列のクラスは変わらない）', async () => {
    const user = userEvent.setup();
    const container = await renderTab();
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
