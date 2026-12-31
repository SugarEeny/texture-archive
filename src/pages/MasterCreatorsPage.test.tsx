import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterCreatorsPage } from './MasterCreatorsPage';
import { api } from '../services/api';
import type { CreatorWithUsage, EntityLink, EntityMergePreview } from '../services/api';
import { MasterDataContext } from '../contexts/MasterContext';
import type { MasterDataContextValue } from '../contexts/MasterContext';

vi.mock('../services/api');

const masterData: MasterDataContextValue = {
  contentTypes: [],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [],
  creatorTypes: [
    { id: 'illustrator', name: 'イラスト' },
    { id: 'voice', name: '声優' }
  ],
  platforms: [],
  creatorsWithId: [],
  isLoaded: true,
  refresh: async () => {}
};

const existingLink: EntityLink = {
  id: 1,
  url: 'https://example.com/a',
  label: null,
  sortOrder: 0,
  platform: null,
  resolvedBy: null
};

const mockCreators: CreatorWithUsage[] = [
  {
    id: 1,
    name: '花子',
    distinguishingText: '作画担当',
    iconPath: null,
    coverPath: null,
    usageCount: 3,
    links: [existingLink],
    aliases: ['はなこ'],
    adult: null,
    roleIds: ['illustrator']
  },
  {
    id: 2,
    name: '太郎',
    distinguishingText: null,
    iconPath: null,
    coverPath: null,
    usageCount: 0,
    links: [],
    aliases: [],
    adult: null,
    roleIds: ['voice']
  }
];

const mergePreview: EntityMergePreview = {
  from: { id: 2, name: '太郎', distinguishingText: null },
  to: { id: 1, name: '花子', distinguishingText: null },
  finalName: '花子',
  newAliases: ['太郎'],
  counts: { contents: 1, favorites: 0, links: 0, plans: 0, aliases: 0 }
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getCreators).mockResolvedValue(mockCreators);
  vi.mocked(api.getPlatforms).mockResolvedValue([
    {
      id: 10,
      name: 'サンプルストアA',
      type: 'purchase',
      iconPath: 'platforms/10/icon.webp',
      domains: ['example.com'],
      aliases: [],
      billingPeriod: 'rolling',
      provisional: false,
      sourceName: null,
      usageCount: 0
    }
  ]);
  vi.mocked(api.createCreator).mockResolvedValue({
    id: 3,
    name: '新クリエイター',
    distinguishingText: null,
    iconPath: null,
    coverPath: null,
    usageCount: 0,
    links: [],
    aliases: [],
    adult: null,
    roleIds: []
  });
  vi.mocked(api.updateCreator).mockResolvedValue({ ...mockCreators[0], name: '更新済み' });
  vi.mocked(api.deleteCreator).mockResolvedValue(undefined);
  vi.mocked(api.previewEntityMerge).mockResolvedValue(mergePreview);
  vi.mocked(api.applyEntityMerge).mockResolvedValue(mergePreview);
});

async function renderPage() {
  const { container } = render(
    <MasterDataContext.Provider value={masterData}>
      <MasterCreatorsPage />
    </MasterDataContext.Provider>
  );
  await screen.findByText('花子');
  return container;
}

function getItemByName(name: string) {
  return screen.getByText(name).closest('[role="listitem"]') as HTMLElement;
}

/** 行そのものが 1 つのボタン（押すと編集ダイアログが開く） */
function getRowButton(name: string) {
  return within(getItemByName(name)).getByRole('button');
}

/** 編集ダイアログ（削除確認が重なっていない間はダイアログは 1 つ） */
function getEditDialog() {
  return screen.getByText('クリエイターを編集').closest('[role="dialog"]') as HTMLElement;
}

function getConfirmDialog() {
  return screen.getByText('削除の確認').closest('[role="dialog"]') as HTMLElement;
}

// 編集ダイアログの「⋯」は Radix の DropdownMenu。pointer-events の検査に引っかかるので既存のメニューのテストと同じ設定にする
const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

/** 行を押して編集ダイアログを開き、「⋯」メニューを開く */
async function openMenu(user: ReturnType<typeof setupUser>, name: string) {
  await user.click(getRowButton(name));
  await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
}

describe('MasterCreatorsPage', () => {
  it('adult が true の行だけ名前の右に R18 が出る（false では出ない）', async () => {
    vi.mocked(api.getCreators).mockResolvedValue([
      { ...mockCreators[0], adult: true },
      { ...mockCreators[1], adult: false }
    ]);
    await renderPage();
    expect(within(getItemByName('花子')).getByText('R18')).toBeInTheDocument();
    expect(within(getItemByName('太郎')).queryByText('R18')).not.toBeInTheDocument();
  });

  it('adult が null の行には R18 が出ない', async () => {
    await renderPage();
    expect(screen.queryByText('R18')).not.toBeInTheDocument();
  });

  it('isLoading=true のときスピナーが表示される', () => {
    vi.mocked(api.getCreators).mockImplementation(() => new Promise(() => {}));
    render(<MasterCreatorsPage />);
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('isLoading=true のとき「データがありません」が表示されない', () => {
    vi.mocked(api.getCreators).mockImplementation(() => new Promise(() => {}));
    render(<MasterCreatorsPage />);
    expect(screen.queryByText('データがありません')).not.toBeInTheDocument();
  });

  it('データ取得後にスピナーが消えてデータが表示される', async () => {
    await renderPage();
    expect(screen.queryByTestId('loading-spinner')).not.toBeInTheDocument();
    expect(screen.getByText('花子')).toBeInTheDocument();
  });

  it('クリエイター一覧が表示される', async () => {
    await renderPage();
    expect(screen.getByText('花子')).toBeInTheDocument();
    expect(screen.getByText('太郎')).toBeInTheDocument();
  });

  it('識別テキストが表示される', async () => {
    await renderPage();
    expect(screen.getByText(/作画担当/)).toBeInTheDocument();
  });

  it('別名がある行には一覧に別名が表示される', async () => {
    await renderPage();
    expect(screen.getByText('別名: はなこ')).toBeInTheDocument();
  });

  it('別名が無い行には一覧に別名の行が表示されない', async () => {
    await renderPage();
    const item = getItemByName('太郎');
    expect(within(item).queryByText(/^別名:/)).not.toBeInTheDocument();
  });

  it('アバター（頭文字）は ItemMedia に包まれず、共通のアイコン枠（MasterRowIcon）で行（button）の直下に並ぶ', async () => {
    await renderPage();
    const avatar = within(getItemByName('花子')).getByText('花');
    expect(avatar.closest('[data-slot="item-media"]')).toBeNull();
    const frame = avatar.closest('[data-testid="master-row-icon"]') as HTMLElement;
    expect(frame).not.toBeNull();
    expect(frame.parentElement).toBe(getRowButton('花子'));
  });

  it('行をクリックすると編集モーダルが開き、その行の ID が出る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('花子'));
    expect(screen.getByText('クリエイターを編集')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ID 1 をコピー' })).toBeInTheDocument();
  });

  it('検索欄に ID を入れると、その ID の行だけが残る', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('キーワード・ID で絞り込み'), '2');
    expect(getRowButton('太郎')).toBeInTheDocument();
    expect(screen.queryByText('花子')).not.toBeInTheDocument();
  });

  it('一覧の行に「編集」「削除」「統合」ボタンは出ない（行が 1 つのボタン）', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '統合' })).not.toBeInTheDocument();
    expect(within(getItemByName('花子')).getAllByRole('button')).toHaveLength(1);
  });

  it('編集モーダルに既存の外部リンクが表示される', async () => {
    await renderPage();
    await userEvent.click(getRowButton('花子'));
    expect(screen.getByLabelText('リンクURL')).toHaveValue('https://example.com/a');
  });

  it('編集モーダルで足したリンクが保存時に送られる', async () => {
    await renderPage();
    await userEvent.click(getRowButton('太郎'));
    await userEvent.click(screen.getByRole('button', { name: 'リンクを追加' }));
    await userEvent.type(screen.getByLabelText('リンクURL'), 'https://example.net/x');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.updateCreator).toHaveBeenCalledWith(
      2,
      expect.objectContaining({
        links: [{ url: 'https://example.net/x', label: null, platformId: null }]
      })
    );
  });

  it('編集の保存でカバーを選ぶと uploadCreatorCover が呼ばれる', async () => {
    await renderPage();
    await userEvent.click(getRowButton('太郎'));
    const file = new File(['dummy'], 'cover.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('banner-file-input'), { target: { files: [file] } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.uploadCreatorCover).toHaveBeenCalledWith(2, file));
  });

  it('編集の保存で登録済みカバーをクリアすると deleteCreatorCover が呼ばれる', async () => {
    vi.mocked(api.getCreators).mockResolvedValue([
      { ...mockCreators[0] },
      { ...mockCreators[1], coverPath: 'cover-0123456789ab.png' }
    ]);
    await renderPage();
    await userEvent.click(getRowButton('太郎'));
    await userEvent.click(within(getEditDialog()).getByRole('button', { name: 'クリア' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.deleteCreatorCover).toHaveBeenCalledWith(2));
  });

  it('追加でもカバーを選べば作成後に uploadCreatorCover が呼ばれる', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.type(screen.getByPlaceholderText('クリエイター名'), '新人');
    const file = new File(['dummy'], 'cover.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('banner-file-input'), { target: { files: [file] } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.uploadCreatorCover).toHaveBeenCalled());
    expect(vi.mocked(api.uploadCreatorCover).mock.calls[0][1]).toBe(file);
  });

  it('編集モーダルに既存の別名がチップで表示される', async () => {
    await renderPage();
    await userEvent.click(getRowButton('花子'));
    expect(screen.getByText('はなこ')).toBeInTheDocument();
  });

  it('編集モーダルで足した別名が保存時に送られる', async () => {
    await renderPage();
    await userEvent.click(getRowButton('太郎'));
    await userEvent.type(screen.getByLabelText('別名を追加'), 'たろちゃん{Enter}');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.updateCreator).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ aliases: ['たろちゃん'] })
    );
  });

  it('編集モーダルは行の adult を初期値にし、変えた adult を保存時に送る', async () => {
    vi.mocked(api.getCreators).mockResolvedValue([
      { ...mockCreators[0], adult: true },
      mockCreators[1]
    ]);
    await renderPage();
    await userEvent.click(getRowButton('花子'));
    expect(screen.getByRole('radio', { name: 'あり' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('radio', { name: 'なし' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.updateCreator).toHaveBeenCalledWith(1, expect.objectContaining({ adult: false }));
  });

  it('編集で成人向けを触らなければ adult を送らない', async () => {
    await renderPage();
    await userEvent.click(getRowButton('太郎'));
    await userEvent.type(screen.getByLabelText('別名を追加'), 'たろちゃん{Enter}');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(vi.mocked(api.updateCreator).mock.calls[0][1]).not.toHaveProperty('adult');
  });

  it('追加で成人向けを選ぶと createCreator へ adult を渡す', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.type(screen.getByPlaceholderText('クリエイター名'), '新人');
    await userEvent.click(screen.getByRole('radio', { name: 'あり' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() =>
      expect(api.createCreator).toHaveBeenCalledWith(expect.objectContaining({ adult: true }))
    );
  });

  // プラットフォーム側でアイコンを登録したら、リンク編集のバッジまで届いていることを固定する
  it('リンクのプラットフォーム選択にアイコンが出る', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    await renderPage();
    await user.click(getRowButton('花子'));
    await user.click(screen.getByRole('button', { name: /プラットフォームを選択/ }));
    const item = await screen.findByRole('menuitem', { name: /サンプルストアA/ });
    expect(item.querySelector('img')).toHaveAttribute(
      'src',
      '/api/media/platforms/10/icon?v=icon.webp'
    );
  });

  it('外側コンテナが safe-area フラッシュクラスを持つ', () => {
    const { container } = render(<MasterCreatorsPage />);
    expect(container.firstElementChild?.className ?? '').toContain('safe-area-inset-left');
  });
});

describe('MasterCreatorsPage の統合', () => {
  async function openMerge(user: ReturnType<typeof setupUser>, name: string) {
    await openMenu(user, name);
    await user.click(await screen.findByRole('menuitem', { name: '統合…' }));
  }

  it('編集ダイアログの「⋯」→「統合…」で、編集が閉じて統合ダイアログが開く', async () => {
    const user = setupUser();
    await renderPage();
    await openMerge(user, '太郎');
    expect(screen.getByText('クリエイターを統合')).toBeInTheDocument();
    // 統合は編集ダイアログを閉じてから開く（未保存の入力は捨てる）
    await waitFor(() => expect(screen.queryByText('クリエイターを編集')).not.toBeInTheDocument());
  });

  it('統合… → ダイアログ → 件数を確認 → 統合する で API が呼ばれ一覧が再取得され閉じる', async () => {
    const user = setupUser();
    await renderPage();
    await openMerge(user, '太郎');

    await user.click(
      within(screen.getByRole('radiogroup', { name: '統合する相手' })).getByRole('radio', {
        name: '花子'
      })
    );
    await user.click(screen.getByRole('button', { name: '件数を確認' }));
    expect(api.previewEntityMerge).toHaveBeenCalledWith('creator', {
      fromId: 2,
      toId: 1,
      keepName: 'to'
    });

    await user.click(screen.getByRole('button', { name: '統合する' }));
    expect(api.applyEntityMerge).toHaveBeenCalledWith('creator', {
      fromId: 2,
      toId: 1,
      keepName: 'to'
    });
    // マウント時の初回取得 + 統合後の再取得
    expect(api.getCreators).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('クリエイターを統合')).not.toBeInTheDocument();
  });

  it('統合ダイアログを閉じて開き直すと初期状態に戻る', async () => {
    const user = setupUser();
    await renderPage();
    await openMerge(user, '太郎');
    await user.click(
      within(screen.getByRole('radiogroup', { name: '統合する相手' })).getByRole('radio', {
        name: '花子'
      })
    );
    await user.click(screen.getByRole('button', { name: '件数を確認' }));
    expect(screen.getByRole('button', { name: '統合する' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(screen.queryByText('クリエイターを統合')).not.toBeInTheDocument();

    await openMerge(user, '太郎');
    expect(screen.getByText('クリエイターを統合')).toBeInTheDocument();
    // 相手を選び直していないので下見前 = 実行不可（開き直しで初期化されている）
    expect(screen.getByRole('button', { name: '統合する' })).toBeDisabled();
  });
});

describe('MasterCreatorsPage（編集ダイアログの「⋯」と削除）', () => {
  it('追加モーダルには「⋯」も削除も出ない（操作する対象が無い）', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('クリエイターを追加')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('編集ダイアログの左に「⋯」が出て、削除ボタンは直置きされない', async () => {
    await renderPage();
    await userEvent.click(getRowButton('太郎'));
    const dialog = within(getEditDialog());
    expect(dialog.getByRole('button', { name: 'その他の操作' })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('メニューには「統合…」と、区切り線の下の「削除」が並ぶ', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '太郎');
    const merge = await screen.findByRole('menuitem', { name: '統合…' });
    const del = screen.getByRole('menuitem', { name: '削除' });
    const separator = screen.getByRole('separator');
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(merge, separator)).toBe(true);
    expect(follows(separator, del)).toBe(true);
    expect(merge.querySelector('svg')).not.toBeNull();
  });

  it('使用件数 0 のクリエイターは、メニューの削除が有効', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '太郎');
    const del = await screen.findByRole('menuitem', { name: '削除' });
    expect(del).not.toHaveAttribute('aria-disabled');
  });

  it('使用中のクリエイターは、削除が aria-disabled で理由の文が項目の中に出て、選んでも確認は開かない', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '花子');
    const del = await screen.findByRole('menuitem', { name: /削除/ });
    expect(del).toHaveAttribute('aria-disabled', 'true');
    expect(within(del).getByText('3件の作品で使用中のため削除できません')).toBeInTheDocument();
    await user.click(del);
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
    expect(api.deleteCreator).not.toHaveBeenCalled();
  });

  it('メニューの削除 → 確認は編集ダイアログの上に重なり、編集は開いたまま', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '太郎');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    expect(within(getConfirmDialog()).getByText(/「太郎」/)).toBeInTheDocument();
    expect(screen.getByText('クリエイターを編集')).toBeInTheDocument();
    expect(api.deleteCreator).not.toHaveBeenCalled();
  });

  it('確認で「削除する」を押すと deleteCreator が呼ばれ、確認も編集も閉じる', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '太郎');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(api.deleteCreator).toHaveBeenCalledWith(2);
    await waitFor(() => expect(screen.queryByText('クリエイターを編集')).not.toBeInTheDocument());
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('確認で Escape を押すと確認だけ閉じ、編集は開いたまま入力も残る', async () => {
    const user = setupUser();
    await renderPage();
    await user.click(getRowButton('太郎'));
    await user.type(screen.getByDisplayValue('太郎'), 'さん');
    await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    expect(screen.getByText('削除の確認')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(screen.getByText('クリエイターを編集')).toBeInTheDocument();
    expect(screen.getByDisplayValue('太郎さん')).toBeInTheDocument();
    expect(api.deleteCreator).not.toHaveBeenCalled();
  });

  it('削除に失敗したら、編集ダイアログの中にエラーを出して開いたままにする', async () => {
    vi.mocked(api.deleteCreator).mockRejectedValueOnce(new Error('削除できませんでした'));
    const user = setupUser();
    await renderPage();
    await openMenu(user, '太郎');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    const alert = await within(getEditDialog()).findByRole('alert');
    expect(alert).toHaveTextContent('削除できませんでした');
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('Error 以外で失敗したら「削除に失敗しました」を出す', async () => {
    vi.mocked(api.deleteCreator).mockRejectedValueOnce('boom');
    const user = setupUser();
    await renderPage();
    await openMenu(user, '太郎');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '削除に失敗しました'
    );
  });

  it('失敗の後に閉じて開き直したとき、前のエラーは残らない', async () => {
    vi.mocked(api.deleteCreator).mockRejectedValueOnce(new Error('失敗した'));
    const user = setupUser();
    await renderPage();
    await openMenu(user, '太郎');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    await within(getEditDialog()).findByRole('alert');

    await user.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText('クリエイターを編集')).not.toBeInTheDocument());
    await user.click(getRowButton('太郎'));
    expect(within(getEditDialog()).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('MasterCreatorsPage（絞り込み）', () => {
  it('別名で絞り込むとその行が残る', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('キーワード・ID で絞り込み'), 'はなこ');
    expect(screen.getByText('花子')).toBeInTheDocument();
    expect(screen.queryByText('太郎')).not.toBeInTheDocument();
  });
});

describe('MasterCreatorsPage（ドロワーの絞り込み）', () => {
  it('ドロワーで役割を選ぶと一覧が絞れてチップが出る。× で戻る', async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(screen.getByRole('button', { name: 'イラスト' }));

    expect(screen.getByText('花子')).toBeInTheDocument();
    expect(screen.queryByText('太郎')).not.toBeInTheDocument();

    // ヘッダー下のチップはドロワーの外側にあり、開いている間の外側クリックは
    // capture で握り潰される仕様（MasterFilterButton）。先にドロワーを閉じる
    await user.keyboard('{Escape}');
    expect(screen.getByText('役割: イラスト')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '「役割: イラスト」を外す' }));
    expect(screen.getByText('太郎')).toBeInTheDocument();
  });

  it('件数が "shown / total件" で表示される', async () => {
    const user = userEvent.setup();
    await renderPage();
    expect(screen.getByText('2件')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(screen.getByRole('button', { name: 'イラスト' }));
    expect(screen.getByText('1 / 2件')).toBeInTheDocument();
  });

  it('条件に一致する行が無いとき「条件に一致するデータがありません」を表示する', async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    // 声優 = 太郎のみ一致・外部リンクあり = 花子のみ一致（AND で 0 件になる）
    await user.click(screen.getByRole('button', { name: '声優' }));
    const linksGroup = screen.getByRole('radiogroup', { name: '外部リンク' });
    await user.click(within(linksGroup).getByRole('radio', { name: 'あり' }));

    expect(screen.getByText('条件に一致するデータがありません')).toBeInTheDocument();
  });

  it('検索語と絞り込み条件の両方が効いた件数になる', async () => {
    const user = userEvent.setup();
    await renderPage();

    // 「は」は花子の別名「はなこ」にだけ一致する
    await user.type(screen.getByPlaceholderText('キーワード・ID で絞り込み'), 'は');
    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(screen.getByRole('button', { name: 'イラスト' }));

    expect(screen.getByText('花子')).toBeInTheDocument();
    expect(screen.getByText('1 / 2件')).toBeInTheDocument();
  });

  it('ドロワーを開いている間だけ一覧を左へ寄せる（一覧の列のクラスは変わらない）', async () => {
    const user = userEvent.setup();
    const container = await renderPage();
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

describe('MasterCreatorsPage（ブラウザの戻るでモーダルを閉じる）', () => {
  beforeEach(() => {
    // 印の無い土台の履歴から始める
    history.pushState({}, '');
  });

  it('編集ダイアログを開いて戻ると閉じる', async () => {
    const user = setupUser();
    await renderPage();
    await user.click(getRowButton('太郎'));
    expect(screen.getByText('クリエイターを編集')).toBeInTheDocument();
    act(() => history.back());
    await waitFor(() => expect(screen.queryByText('クリエイターを編集')).not.toBeInTheDocument());
  });

  it('削除確認が重なっているとき戻ると確認だけ閉じ、もう一度戻ると編集も閉じる', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '太郎');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    expect(screen.getByText('削除の確認')).toBeInTheDocument();
    act(() => history.back());
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(screen.getByText('クリエイターを編集')).toBeInTheDocument();
    act(() => history.back());
    await waitFor(() => expect(screen.queryByText('クリエイターを編集')).not.toBeInTheDocument());
  });

  it('編集 →「統合…」で開いた統合ダイアログは、少し待っても開いたまま', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '太郎');
    await user.click(await screen.findByRole('menuitem', { name: '統合…' }));
    expect(screen.getByText('クリエイターを統合')).toBeInTheDocument();
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(screen.getByText('クリエイターを統合')).toBeInTheDocument();
  });
});
