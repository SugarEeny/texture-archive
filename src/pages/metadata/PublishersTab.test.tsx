import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PublishersTab } from './PublishersTab';
import { usePublishers } from '@/hooks/usePublishers';
import { api } from '@/services/api';
import type { PublisherWithUsage, EntityLink, EntityMergePreview } from '@/services/api';

vi.mock('@/hooks/usePublishers');
// 統合ダイアログの下見・実行は api を直接呼ぶため、こちらは実 fetch を避けて自動モックする
// （uploadPublisherIcon 等ほかのメソッドも自動モックされるが、既存テストは iconFile を使わない）
vi.mock('@/services/api');
// プラットフォーム一覧はリンクの手動指定にしか使わないので、ここでは取得を止めるだけでよい
vi.mock('@/hooks/usePlatforms', () => ({
  usePlatforms: () => ({
    platforms: [{ id: 10, name: 'サンプルストアA', type: 'purchase', usageCount: 0 }],
    isLoading: false,
    createPlatform: vi.fn(),
    updatePlatform: vi.fn(),
    deletePlatform: vi.fn()
  })
}));

const existingLink: EntityLink = {
  id: 1,
  url: 'https://example.com/a',
  label: null,
  sortOrder: 0,
  platform: null,
  resolvedBy: null
};

const mockPublishers: PublisherWithUsage[] = [
  {
    id: 1,
    name: 'パブA',
    nameReading: null,
    iconPath: '/icon.png',
    usageCount: 3,
    links: [existingLink],
    aliases: ['ぱぶえー']
  },
  { id: 2, name: 'パブB', nameReading: null, iconPath: null, usageCount: 0, links: [], aliases: [] }
];

const mockHook = {
  publishers: mockPublishers,
  isLoading: false,
  createPublisher: vi.fn(),
  updatePublisher: vi.fn(),
  deletePublisher: vi.fn(),
  refresh: vi.fn()
};

const mergePreview: EntityMergePreview = {
  from: { id: 2, name: 'パブB', distinguishingText: null },
  to: { id: 1, name: 'パブA', distinguishingText: null },
  finalName: 'パブA',
  newAliases: ['パブB'],
  counts: { contents: 1, favorites: 0, links: 0, aliases: 0 }
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(usePublishers).mockReturnValue(mockHook);
  vi.mocked(api.previewEntityMerge).mockResolvedValue(mergePreview);
  vi.mocked(api.applyEntityMerge).mockResolvedValue(mergePreview);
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
  return screen.getByText('パブリッシャーを編集').closest('[role="dialog"]') as HTMLElement;
}

function getConfirmDialog() {
  return screen.getByText('削除の確認').closest('[role="dialog"]') as HTMLElement;
}

// 編集ダイアログの「⋯」は Radix の DropdownMenu。pointer-events の検査に引っかかるので既存のメニューのテストと同じ設定にする
const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

async function renderTab() {
  await act(async () => {
    render(<PublishersTab />);
  });
}

/** 行を押して編集ダイアログを開き、「⋯」メニューを開く */
async function openMenu(user: ReturnType<typeof setupUser>, name: string) {
  await user.click(getRowButton(name));
  await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
}

describe('PublishersTab', () => {
  it('isLoading=true のときスピナーが表示される', async () => {
    vi.mocked(usePublishers).mockReturnValue({ ...mockHook, isLoading: true, publishers: [] });
    await act(async () => {
      render(<PublishersTab />);
    });
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('isLoading=true のとき「データがありません」が表示されない', async () => {
    vi.mocked(usePublishers).mockReturnValue({ ...mockHook, isLoading: true, publishers: [] });
    await act(async () => {
      render(<PublishersTab />);
    });
    expect(screen.queryByText('データがありません')).not.toBeInTheDocument();
  });

  it('isLoading=false かつデータあり のときスピナーが表示されない', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    expect(screen.queryByTestId('loading-spinner')).not.toBeInTheDocument();
  });

  it('パブリッシャー一覧が表示される', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    expect(screen.getByText('パブA')).toBeInTheDocument();
    expect(screen.getByText('パブB')).toBeInTheDocument();
  });

  it('別名がある行には一覧に別名が表示される', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    expect(screen.getByText('別名: ぱぶえー')).toBeInTheDocument();
  });

  it('別名が無い行には一覧に別名の行が表示されない', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    const item = getItemByName('パブB');
    expect(within(item).queryByText(/^別名:/)).not.toBeInTheDocument();
  });

  it('iconPath があるとき img が表示される', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    const img = screen.getByRole('img', { name: 'パブA' });
    expect(img).toHaveAttribute('src', '/api/media/publishers/1/icon?v=icon.png');
  });

  it('アイコン画像は ItemMedia（image 型の object-cover）に包まれず object-contain で出る（切り抜かれない）', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    const img = screen.getByRole('img', { name: 'パブA' });
    expect(img.closest('[data-slot="item-media"]')).toBeNull();
    expect(img).toHaveClass('object-contain');
    // 行（button）の直下に並ぶ共通のアイコン枠（MasterRowIcon）に入る
    const frame = img.closest('[data-testid="master-row-icon"]') as HTMLElement;
    expect(frame).not.toBeNull();
    expect(frame.parentElement).toBe(within(getItemByName('パブA')).getByRole('button'));
  });

  it('iconPath が null のとき img が表示されない', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    const images = screen.getAllByRole('img');
    expect(images).toHaveLength(1);
  });

  it('追加ボタンでモーダルが開く', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('パブリッシャーを追加')).toBeInTheDocument();
  });

  it('行をクリックすると編集モーダルが開き、その行の ID が出る', async () => {
    await renderTab();
    await userEvent.click(getRowButton('パブA'));
    expect(screen.getByText('パブリッシャーを編集')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ID 1 をコピー' })).toBeInTheDocument();
  });

  it('検索欄に ID を入れると、その ID の行だけが残る', async () => {
    await renderTab();
    await userEvent.type(screen.getByPlaceholderText('キーワード・ID で絞り込み'), '2');
    expect(getRowButton('パブB')).toBeInTheDocument();
    expect(screen.queryByText('パブA')).not.toBeInTheDocument();
  });

  it('一覧の行に「編集」「削除」「統合」ボタンは出ない（行が 1 つのボタン）', async () => {
    await renderTab();
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '統合' })).not.toBeInTheDocument();
    expect(within(getItemByName('パブA')).getAllByRole('button')).toHaveLength(1);
  });

  it('編集モーダルに既存の外部リンクが表示される', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    await userEvent.click(getRowButton('パブA'));
    expect(screen.getByLabelText('リンクURL')).toHaveValue('https://example.com/a');
  });

  it('編集モーダルで足したリンクが保存時に送られる', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    await userEvent.click(getRowButton('パブB'));
    await userEvent.click(screen.getByRole('button', { name: 'リンクを追加' }));
    await userEvent.type(screen.getByLabelText('リンクURL'), 'https://example.net/x');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(mockHook.updatePublisher).toHaveBeenCalledWith(
      2,
      expect.objectContaining({
        links: [{ url: 'https://example.net/x', label: null, platformId: null }]
      })
    );
  });

  it('編集モーダルに既存の別名がチップで表示される', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    await userEvent.click(getRowButton('パブA'));
    expect(screen.getByText('ぱぶえー')).toBeInTheDocument();
  });

  it('編集モーダルで足した別名が保存時に送られる', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    await userEvent.click(getRowButton('パブB'));
    await userEvent.type(screen.getByLabelText('別名を追加'), 'ぱぶびー{Enter}');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(mockHook.updatePublisher).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ aliases: ['ぱぶびー'] })
    );
  });

  it('外側コンテナが safe-area フラッシュクラスを持つ', () => {
    const { container } = render(<PublishersTab />);
    expect(container.firstElementChild?.className ?? '').toContain('safe-area-inset-left');
  });
});

describe('PublishersTabの統合', () => {
  async function openMerge(user: ReturnType<typeof setupUser>, name: string) {
    await openMenu(user, name);
    await user.click(await screen.findByRole('menuitem', { name: '統合…' }));
  }

  it('編集ダイアログの「⋯」→「統合…」で、編集が閉じて統合ダイアログが開く', async () => {
    const user = setupUser();
    await renderTab();
    await openMerge(user, 'パブB');
    expect(screen.getByText('パブリッシャーを統合')).toBeInTheDocument();
    // 統合は編集ダイアログを閉じてから開く（未保存の入力は捨てる）
    await waitFor(() => expect(screen.queryByText('パブリッシャーを編集')).not.toBeInTheDocument());
  });

  it('統合… → ダイアログ → 件数を確認 → 統合する で API が呼ばれ一覧が再取得され閉じる', async () => {
    const user = setupUser();
    await renderTab();
    await openMerge(user, 'パブB');

    await user.click(
      within(screen.getByRole('radiogroup', { name: '統合する相手' })).getByRole('radio', {
        name: 'パブA'
      })
    );
    await user.click(screen.getByRole('button', { name: '件数を確認' }));
    expect(api.previewEntityMerge).toHaveBeenCalledWith('publisher', {
      fromId: 2,
      toId: 1,
      keepName: 'to'
    });

    await user.click(screen.getByRole('button', { name: '統合する' }));
    expect(api.applyEntityMerge).toHaveBeenCalledWith('publisher', {
      fromId: 2,
      toId: 1,
      keepName: 'to'
    });
    expect(mockHook.refresh).toHaveBeenCalled();
    expect(screen.queryByText('パブリッシャーを統合')).not.toBeInTheDocument();
  });
});

describe('PublishersTab（編集ダイアログの「⋯」と削除）', () => {
  it('追加モーダルには「⋯」も削除も出ない（操作する対象が無い）', async () => {
    await renderTab();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('パブリッシャーを追加')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('編集ダイアログの左に「⋯」が出て、削除ボタンは直置きされない', async () => {
    await renderTab();
    await userEvent.click(getRowButton('パブB'));
    const dialog = within(getEditDialog());
    expect(dialog.getByRole('button', { name: 'その他の操作' })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('メニューには「統合…」と、区切り線の下の「削除」が並ぶ', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'パブB');
    const merge = await screen.findByRole('menuitem', { name: '統合…' });
    const del = screen.getByRole('menuitem', { name: '削除' });
    const separator = screen.getByRole('separator');
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(merge, separator)).toBe(true);
    expect(follows(separator, del)).toBe(true);
    expect(merge.querySelector('svg')).not.toBeNull();
  });

  it('使用件数 0 は、メニューの削除が有効', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'パブB');
    const del = await screen.findByRole('menuitem', { name: '削除' });
    expect(del).not.toHaveAttribute('aria-disabled');
  });

  it('使用中は、削除が aria-disabled で理由の文が項目の中に出て、選んでも確認は開かない', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'パブA');
    const del = await screen.findByRole('menuitem', { name: /削除/ });
    expect(del).toHaveAttribute('aria-disabled', 'true');
    expect(within(del).getByText('3件の作品で使用中のため削除できません')).toBeInTheDocument();
    await user.click(del);
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
    expect(mockHook.deletePublisher).not.toHaveBeenCalled();
  });

  it('メニューの削除 → 確認は編集ダイアログの上に重なり、編集は開いたまま', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'パブB');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    expect(within(getConfirmDialog()).getByText(/「パブB」/)).toBeInTheDocument();
    expect(screen.getByText('パブリッシャーを編集')).toBeInTheDocument();
    expect(mockHook.deletePublisher).not.toHaveBeenCalled();
  });

  it('確認で「削除する」を押すと delete が呼ばれ、確認も編集も閉じる', async () => {
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'パブB');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(mockHook.deletePublisher).toHaveBeenCalledWith(2);
    await waitFor(() => expect(screen.queryByText('パブリッシャーを編集')).not.toBeInTheDocument());
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('確認で Escape を押すと確認だけ閉じ、編集は開いたまま入力も残る', async () => {
    const user = setupUser();
    await renderTab();
    await user.click(getRowButton('パブB'));
    await user.type(screen.getByDisplayValue('パブB'), '2');
    await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    expect(screen.getByText('削除の確認')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(screen.getByText('パブリッシャーを編集')).toBeInTheDocument();
    expect(screen.getByDisplayValue('パブB2')).toBeInTheDocument();
    expect(mockHook.deletePublisher).not.toHaveBeenCalled();
  });

  it('削除に失敗したら、編集ダイアログの中にエラーを出して開いたままにする', async () => {
    mockHook.deletePublisher.mockRejectedValueOnce(new Error('削除できませんでした'));
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'パブB');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    const alert = await within(getEditDialog()).findByRole('alert');
    expect(alert).toHaveTextContent('削除できませんでした');
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('Error 以外で失敗したら「削除に失敗しました」を出す', async () => {
    mockHook.deletePublisher.mockRejectedValueOnce('boom');
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'パブB');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '削除に失敗しました'
    );
  });

  it('失敗の後に閉じて開き直したとき、前のエラーは残らない', async () => {
    mockHook.deletePublisher.mockRejectedValueOnce(new Error('失敗した'));
    const user = setupUser();
    await renderTab();
    await openMenu(user, 'パブB');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    await within(getEditDialog()).findByRole('alert');

    await user.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText('パブリッシャーを編集')).not.toBeInTheDocument());
    await user.click(getRowButton('パブB'));
    expect(within(getEditDialog()).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('PublishersTab（絞り込み）', () => {
  it('別名で絞り込むとその行が残る', async () => {
    await act(async () => {
      render(<PublishersTab />);
    });
    await userEvent.type(screen.getByPlaceholderText('キーワード・ID で絞り込み'), 'ぱぶえー');
    expect(screen.getByText('パブA')).toBeInTheDocument();
    expect(screen.queryByText('パブB')).not.toBeInTheDocument();
  });
});

describe('PublishersTab（ドロワーの絞り込み）', () => {
  async function renderTab() {
    let container!: HTMLElement;
    await act(async () => {
      container = render(<PublishersTab />).container;
    });
    return container;
  }

  it('別名ありを選ぶと一覧が絞れてチップが出る。× で戻る', async () => {
    const user = userEvent.setup();
    await renderTab();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    const aliasGroup = screen.getByRole('radiogroup', { name: '別名' });
    await user.click(within(aliasGroup).getByRole('radio', { name: 'あり' }));

    expect(screen.getByText('パブA')).toBeInTheDocument();
    expect(screen.queryByText('パブB')).not.toBeInTheDocument();

    // ヘッダー下のチップはドロワーの外側にあり、開いている間の外側クリックは
    // capture で握り潰される仕様（MasterFilterButton）。先にドロワーを閉じる
    await user.keyboard('{Escape}');
    expect(screen.getByText('別名あり')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '「別名あり」を外す' }));
    expect(screen.getByText('パブB')).toBeInTheDocument();
  });

  it('件数が "shown / total件" で表示される', async () => {
    const user = userEvent.setup();
    await renderTab();
    expect(screen.getByText('2件')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    const aliasGroup = screen.getByRole('radiogroup', { name: '別名' });
    await user.click(within(aliasGroup).getByRole('radio', { name: 'あり' }));
    expect(screen.getByText('1 / 2件')).toBeInTheDocument();
  });

  it('条件に一致する行が無いとき「条件に一致するデータがありません」を表示する', async () => {
    const user = userEvent.setup();
    await renderTab();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    // 別名あり = パブA のみ一致・外部リンクあり = パブA のみ一致だが、
    // アイコンなしを選ぶとパブA(iconPath あり)が外れて 0 件になる
    const aliasGroup = screen.getByRole('radiogroup', { name: '別名' });
    await user.click(within(aliasGroup).getByRole('radio', { name: 'あり' }));
    const iconGroup = screen.getByRole('radiogroup', { name: 'アイコン' });
    await user.click(within(iconGroup).getByRole('radio', { name: 'なし' }));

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
