import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterTagsPage } from './MasterTagsPage';
import { api } from '../services/api';
import { resetFilterTagDataForTest } from '../hooks/useFilterTagData';
import {
  clearAllCache,
  isStale,
  setCache,
  subscribeToCacheInvalidation
} from '../hooks/useContentsCache';
import type { TagCategoryWithCount, TagDetail, TagRemapPreview } from '../services/api';

vi.mock('../services/api');
// VirtuosoGrid は jsdom で動かない。全部の行を並べる
vi.mock('react-virtuoso', () => ({
  VirtuosoGrid: ({
    totalCount,
    itemContent
  }: {
    totalCount: number;
    itemContent: (index: number) => React.ReactNode;
  }) => Array.from({ length: totalCount }, (_, i) => <div key={i}>{itemContent(i)}</div>)
}));
// 「タグのページを開く」が useNavigate を使う。Router で包まず navigate だけ差し替える
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mockNavigate
}));
// CSV ボタンが useAuth を読む。ページテストは AuthProvider で包んでいないのでモックする
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAdmin: true }) }));

const mockCategories: TagCategoryWithCount[] = [
  { id: 1, name: 'キャラクター', autoSplit: false, tagCount: 2 },
  { id: 2, name: 'ジャンル', autoSplit: false, tagCount: 0 }
];

const mockTags: TagDetail[] = [
  {
    id: 10,
    name: '魔法少女',
    categoryId: 1,
    adult: false,
    primaryParentId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 5,
    aliases: []
  },
  {
    id: 11,
    name: 'バトル',
    categoryId: 2,
    adult: false,
    primaryParentId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 0,
    aliases: []
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getTagCategoriesWithCount).mockResolvedValue(mockCategories);
  vi.mocked(api.getAllTagsWithDetails).mockResolvedValue(mockTags);
  vi.mocked(api.createTag).mockResolvedValue({
    id: 12,
    name: '新タグ',
    categoryId: null,
    primaryParentId: null
  });
  vi.mocked(api.updateTag).mockResolvedValue(undefined);
  vi.mocked(api.deleteTag).mockResolvedValue(undefined);
  // 保存後のキャッシュ無効化が触るモジュールレベルキャッシュの消費側なのでリセットする
  resetFilterTagDataForTest();
  clearAllCache();
});

async function renderPage() {
  await act(async () => {
    render(<MasterTagsPage />);
  });
  await screen.findByText('魔法少女');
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
  return screen.getByText('タグを編集').closest('[role="dialog"]') as HTMLElement;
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

describe('MasterTagsPage', () => {
  it('isLoading=true のときスピナーが表示される', async () => {
    vi.mocked(api.getTagCategoriesWithCount).mockImplementation(() => new Promise(() => {}));
    vi.mocked(api.getAllTagsWithDetails).mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<MasterTagsPage />);
    });
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('isLoading=true のとき「データがありません」が表示されない', async () => {
    vi.mocked(api.getTagCategoriesWithCount).mockImplementation(() => new Promise(() => {}));
    vi.mocked(api.getAllTagsWithDetails).mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<MasterTagsPage />);
    });
    expect(screen.queryByText('データがありません')).not.toBeInTheDocument();
  });

  it('タグ一覧が表示される', async () => {
    await renderPage();
    expect(screen.getByText('魔法少女')).toBeInTheDocument();
    expect(screen.getByText('バトル')).toBeInTheDocument();
  });

  it('adult のタグの行にだけ R18 が出る', async () => {
    vi.mocked(api.getAllTagsWithDetails).mockResolvedValue([
      { ...mockTags[0], adult: true },
      mockTags[1]
    ]);
    await renderPage();
    expect(await screen.findAllByText('R18')).toHaveLength(1);
  });

  it('カテゴリー名が表示される', async () => {
    await renderPage();
    expect(screen.getByText(/キャラクター/)).toBeInTheDocument();
    expect(screen.getByText(/ジャンル/)).toBeInTheDocument();
  });

  it('絞り込みボタンが表示される', async () => {
    await renderPage();
    expect(screen.getByRole('button', { name: '絞り込み' })).toBeInTheDocument();
  });

  describe('絞り込み', () => {
    beforeEach(() => {
      vi.mocked(api.getAllTagsWithDetails).mockResolvedValue([
        { ...mockTags[0], adult: true },
        mockTags[1],
        {
          ...mockTags[1],
          id: 12,
          name: '変身',
          primaryParentId: 10,
          primaryParentTitle: '魔法少女',
          parentIds: [10]
        }
      ]);
    });

    async function openFilter() {
      await userEvent.click(screen.getByRole('button', { name: /^絞り込み/ }));
      return screen.getByRole('dialog', { name: '絞り込み' });
    }

    it('親タグで絞ると直接の子だけが残り、件数と条件のチップが出る。解除で元に戻る', async () => {
      await renderPage();
      expect(screen.getByText('3件')).toBeInTheDocument();
      const drawer = await openFilter();
      await userEvent.click(within(drawer).getByRole('button', { name: '魔法少女' }));
      expect(getRowButton('変身')).toBeInTheDocument();
      expect(screen.queryByText('バトル')).not.toBeInTheDocument();
      expect(screen.getAllByText('1 / 3件')[0]).toBeInTheDocument();

      await userEvent.keyboard('{Escape}');
      await userEvent.click(screen.getByRole('button', { name: /親タグ: 魔法少女/ }));
      expect(getRowButton('バトル')).toBeInTheDocument();
    });

    it('絞り込んだ行だけを CSV に書き出せる（検索欄の条件も効く）', async () => {
      vi.mocked(api.downloadMasterCsv).mockResolvedValue({ blob: new Blob(['x']), filename: 'a' });
      vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() });
      await renderPage();
      await userEvent.type(screen.getByPlaceholderText('キーワード・ID で絞り込み'), '変身');
      await userEvent.click(screen.getByRole('button', { name: 'CSV' }));
      await userEvent.click(screen.getByRole('button', { name: '絞り込み中の 1件を書き出す' }));
      expect(api.downloadMasterCsv).toHaveBeenCalledWith('tags', 'excel', [12]);
      vi.unstubAllGlobals();
    });

    it('カテゴリーと成人向けでも絞れる', async () => {
      await renderPage();
      const drawer = await openFilter();
      await userEvent.click(within(drawer).getByRole('button', { name: 'ジャンル' }));
      // パネルの候補にも同じ名前が出るので、一覧の行だけを数える
      const rows = screen.queryAllByText('魔法少女').filter((el) => el.closest('[role=listitem]'));
      expect(rows).toEqual([]);
      expect(getRowButton('バトル')).toBeInTheDocument();

      const adult = within(drawer).getByRole('radiogroup', { name: '成人向け' });
      await userEvent.click(within(adult).getByRole('radio', { name: 'あり' }));
      expect(screen.getByText('条件に一致するデータがありません')).toBeInTheDocument();
    });
  });

  it('行をクリックすると編集モーダルが開き、その行の ID が出る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('魔法少女'));
    expect(screen.getByText('タグを編集')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ID 10 をコピー' })).toBeInTheDocument();
  });

  it('検索欄に ID を入れると、その ID の行だけが残る', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('キーワード・ID で絞り込み'), '11');
    expect(getRowButton('バトル')).toBeInTheDocument();
    expect(screen.queryByText('魔法少女')).not.toBeInTheDocument();
  });

  it('一覧の行に「編集」「削除」「統合・分割」ボタンは出ない（行が 1 つのボタン）', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '統合・分割' })).not.toBeInTheDocument();
    expect(within(getItemByName('魔法少女')).getAllByRole('button')).toHaveLength(1);
  });

  it('追加ボタンでタグ追加モーダルが開く', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('タグを追加')).toBeInTheDocument();
  });

  it('SPタブ切替が表示されない', async () => {
    await renderPage();
    expect(screen.queryByRole('tab', { name: 'カテゴリー' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'タグ' })).not.toBeInTheDocument();
  });

  it('外側コンテナが safe-area フラッシュクラスを持つ', () => {
    const { container } = render(<MasterTagsPage />);
    expect(container.firstElementChild?.className ?? '').toContain('safe-area-inset-left');
  });
});

describe('MasterTagsPage の別名編集', () => {
  const tagWithAliases: TagDetail = { ...mockTags[0], aliases: ['まほしょ', 'マジカル'] };

  beforeEach(() => {
    vi.mocked(api.getAllTagsWithDetails).mockResolvedValue([tagWithAliases, mockTags[1]]);
  });

  async function openEditDialog(name: string) {
    await renderPage();
    await userEvent.click(getRowButton(name));
  }

  /** api.updateTag に渡された更新内容（キーの有無まで見たいので objectContaining を使わない） */
  function updateTagPayload() {
    return vi.mocked(api.updateTag).mock.calls[0][1];
  }

  it('編集ダイアログに既存の別名が初期表示される', async () => {
    await openEditDialog('魔法少女');
    expect(screen.getByText('まほしょ')).toBeInTheDocument();
    expect(screen.getByText('マジカル')).toBeInTheDocument();
  });

  it('別名を足して保存すると api.updateTag に aliases が渡る', async () => {
    await openEditDialog('魔法少女');
    await userEvent.type(screen.getByLabelText('別名を追加'), 'まほうしょうじょ{Enter}');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.updateTag).toHaveBeenCalledTimes(1));
    expect(updateTagPayload()).toMatchObject({
      aliases: ['まほしょ', 'マジカル', 'まほうしょうじょ']
    });
  });

  it('別名を削除して保存すると残りの別名だけが渡る', async () => {
    await openEditDialog('魔法少女');
    await userEvent.click(screen.getByRole('button', { name: 'マジカル を削除' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.updateTag).toHaveBeenCalledTimes(1));
    expect(updateTagPayload()).toMatchObject({ aliases: ['まほしょ'] });
  });

  // サーバーは aliases 省略時に既存の別名へ触らないので、既定値で埋めて送ってはいけない
  it('別名を触らずに他のフィールドだけ編集すると aliases が渡らない', async () => {
    await openEditDialog('魔法少女');
    const nameInput = screen.getByPlaceholderText('タグ名');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, '魔法少女A');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.updateTag).toHaveBeenCalledTimes(1));
    expect(updateTagPayload()).toMatchObject({ title: '魔法少女A' });
    expect(updateTagPayload()).not.toHaveProperty('aliases');
  });

  it('保存後にタグのキャッシュが無効化される', async () => {
    setCache('contents:1', { items: [], page: 1, totalPages: 1 });
    // 無効化はページ側の再取得の「後」に走る必要がある（先だと一覧が二重フェッチになる）ので、
    // 通知が飛んだ時点でタグ再取得が済んでいるかを呼び出し回数で見る
    const tagFetchesAtInvalidate = vi.fn();
    const unsubscribe = subscribeToCacheInvalidation(() =>
      tagFetchesAtInvalidate(vi.mocked(api.getAllTagsWithDetails).mock.calls.length)
    );

    await openEditDialog('魔法少女');
    await userEvent.type(screen.getByLabelText('別名を追加'), 'まほうしょうじょ{Enter}');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    await waitFor(() => expect(isStale('contents:1')).toBe(true));
    expect(tagFetchesAtInvalidate).toHaveBeenCalledWith(2);
    unsubscribe();
  });
});

describe('MasterTagsPage の別名追加', () => {
  async function openAddDialog() {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.type(screen.getByPlaceholderText('タグ名'), '新タグ');
  }

  /** api.createTag に渡された作成内容（キーの有無まで見たいので objectContaining を使わない） */
  function createTagPayload() {
    return vi.mocked(api.createTag).mock.calls[0][0];
  }

  it('追加ダイアログで別名を入れて保存すると api.createTag に aliases が渡る', async () => {
    await openAddDialog();
    await userEvent.type(screen.getByLabelText('別名を追加'), 'しんたぐ{Enter}');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.createTag).toHaveBeenCalledTimes(1));
    expect(createTagPayload()).toMatchObject({ name: '新タグ', aliases: ['しんたぐ'] });
  });

  // 作成では「未指定 = 現状維持」が無く、サーバーが空扱いにするのでそのまま通せばよい
  it('別名を入れずに作成しても壊れない', async () => {
    await openAddDialog();
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.createTag).toHaveBeenCalledTimes(1));
    expect(createTagPayload()).toMatchObject({ name: '新タグ' });
    expect(createTagPayload().aliases).toBeUndefined();
  });
});

describe('MasterTagsPage のタグ統合・分割', () => {
  const mockPreview: TagRemapPreview = {
    ops: [
      {
        fromTagId: 10,
        fromTitle: '魔法少女',
        assignmentCount: 5,
        annotationCount: 0,
        targets: [{ toTagId: 11, moved: 4, merged: 1, annotationMoved: 0, annotationMerged: 0 }],
        totalMoved: 4,
        totalMerged: 1
      }
    ],
    totalMoved: 4,
    totalMerged: 1
  };

  beforeEach(() => {
    vi.mocked(api.previewTagRemap).mockResolvedValue(mockPreview);
    vi.mocked(api.applyTagRemap).mockResolvedValue({
      ops: [
        {
          fromTagId: 10,
          movedAssignments: 4,
          mergedAssignments: 1,
          movedAnnotations: 0,
          mergedAnnotations: 0
        }
      ],
      totalMoved: 4,
      totalMerged: 1
    });
  });

  // 統合・分割は編集ダイアログの「⋯」から。編集を閉じてから TagRemapDialog を開く
  async function openRemapDialog(name: string) {
    const user = setupUser();
    await renderPage();
    await openMenu(user, name);
    await user.click(await screen.findByRole('menuitem', { name: '統合・分割…' }));
  }

  /** 引き継ぎ先を選び、下見を通してから実行する（下見なしでは実行ボタンが有効にならない） */
  async function remapTo(targetName: string) {
    await userEvent.click(screen.getByRole('button', { name: `+ ${targetName}` }));
    await userEvent.click(screen.getByRole('button', { name: '件数を確認' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '実行する' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: '実行する' }));
  }

  it('編集ダイアログの「⋯」→「統合・分割…」で、編集が閉じて統合・分割ダイアログが開く', async () => {
    await openRemapDialog('魔法少女');
    expect(screen.getByText('タグの統合・分割')).toBeInTheDocument();
    expect(screen.getByTestId('tag-remap-from')).toHaveTextContent('魔法少女');
    // 統合・分割は編集ダイアログを閉じてから開く（未保存の入力は捨てる）
    await waitFor(() => expect(screen.queryByText('タグを編集')).not.toBeInTheDocument());
  });

  it('下見が api.previewTagRemap を写像1件で呼ぶ', async () => {
    await openRemapDialog('魔法少女');
    await userEvent.click(screen.getByRole('button', { name: '+ バトル' }));
    await userEvent.click(screen.getByRole('button', { name: '件数を確認' }));
    await waitFor(() => expect(api.previewTagRemap).toHaveBeenCalledTimes(1));
    expect(api.previewTagRemap).toHaveBeenCalledWith([
      { fromTagId: 10, toTagIds: [11], keepAlias: true }
    ]);
    // 下見は書き込みを起こさない
    expect(api.applyTagRemap).not.toHaveBeenCalled();
  });

  it('実行すると api.applyTagRemap が呼ばれる', async () => {
    await openRemapDialog('魔法少女');
    await remapTo('バトル');
    await waitFor(() => expect(api.applyTagRemap).toHaveBeenCalledTimes(1));
    expect(api.applyTagRemap).toHaveBeenCalledWith([
      { fromTagId: 10, toTagIds: [11], keepAlias: true }
    ]);
  });

  // runTagMutation を通っているかを「タグ再取得が済んでから通知が飛ぶ」順序で見る
  it('適用後にタグの再取得を待ってからキャッシュが無効化される', async () => {
    setCache('contents:1', { items: [], page: 1, totalPages: 1 });
    const tagFetchesAtInvalidate = vi.fn();
    const unsubscribe = subscribeToCacheInvalidation(() =>
      tagFetchesAtInvalidate(vi.mocked(api.getAllTagsWithDetails).mock.calls.length)
    );

    await openRemapDialog('魔法少女');
    await remapTo('バトル');

    await waitFor(() => expect(isStale('contents:1')).toBe(true));
    expect(tagFetchesAtInvalidate).toHaveBeenCalledWith(2);
    unsubscribe();
  });

  it('サーバーのエラーメッセージがダイアログに出る', async () => {
    vi.mocked(api.applyTagRemap).mockRejectedValue(new Error('写像が循環しています'));
    await openRemapDialog('魔法少女');
    await remapTo('バトル');
    expect(await screen.findByText('写像が循環しています')).toBeInTheDocument();
  });

  it('ヘッダーに CSV ボタンが出る', () => {
    render(<MasterTagsPage />);
    expect(screen.getByRole('button', { name: 'CSV' })).toBeInTheDocument();
  });
});

describe('MasterTagsPage（編集ダイアログの「⋯」と削除）', () => {
  it('追加モーダルには「⋯」も削除も出ない（操作する対象が無い）', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('タグを追加')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('編集ダイアログの左に「⋯」が出て、削除ボタンは直置きされない', async () => {
    await renderPage();
    await userEvent.click(getRowButton('バトル'));
    const dialog = within(getEditDialog());
    expect(dialog.getByRole('button', { name: 'その他の操作' })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('メニューの先頭に「タグのページを開く」（アイコン付き）。押すと編集を閉じて /tags/:id へ', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '魔法少女');
    const items = await screen.findAllByRole('menuitem');
    expect(items[0]).toHaveAccessibleName('タグのページを開く');
    expect(items[0].querySelector('svg')).not.toBeNull();
    await user.click(items[0]);
    // 戻る用の履歴を遷移先で置き換える
    expect(mockNavigate).toHaveBeenCalledWith('/tags/10', { replace: true });
    expect(screen.queryByText('タグを編集')).not.toBeInTheDocument();
  });

  it('メニューには「統合・分割…」と、区切り線の下の「削除」が並ぶ', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, 'バトル');
    const remap = await screen.findByRole('menuitem', { name: '統合・分割…' });
    const del = screen.getByRole('menuitem', { name: '削除' });
    const separator = screen.getByRole('separator');
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(remap, separator)).toBe(true);
    expect(follows(separator, del)).toBe(true);
    expect(remap.querySelector('svg')).not.toBeNull();
  });

  // タグは使用中でも削除できる（紐付けが外れるだけ）。ゲートは掛けず、確認で件数を伝える
  it('使用中のタグでも、メニューの削除は有効（理由は出ない）', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '魔法少女');
    const del = await screen.findByRole('menuitem', { name: '削除' });
    expect(del).not.toHaveAttribute('aria-disabled');
  });

  it('使用中のタグの削除確認に、紐付けが解除される件数を出す', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '魔法少女');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    const confirm = within(getConfirmDialog());
    expect(confirm.getByText(/「魔法少女」/)).toBeInTheDocument();
    expect(confirm.getByText('5件の作品への紐付けも解除されます。')).toBeInTheDocument();
    // 編集ダイアログの上に重なり、編集は開いたまま
    expect(screen.getByText('タグを編集')).toBeInTheDocument();
    expect(api.deleteTag).not.toHaveBeenCalled();
  });

  it('ゴミ箱の作品にも付いているタグの削除確認は、内数を添える', async () => {
    vi.mocked(api.getAllTagsWithDetails).mockResolvedValue([
      { ...mockTags[0], usageCount: 5, contentCount: 4, trashedCount: 1 },
      mockTags[1]
    ]);
    const user = setupUser();
    await renderPage();
    await openMenu(user, '魔法少女');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    expect(
      within(getConfirmDialog()).getByText('5件の作品への紐付けも解除されます（うちゴミ箱 1件）。')
    ).toBeInTheDocument();
  });

  it('未使用のタグの削除確認には、紐付け解除の文を出さない', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, 'バトル');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    expect(within(getConfirmDialog()).getByText(/「バトル」/)).toBeInTheDocument();
    expect(screen.queryByText(/紐付けも解除されます/)).not.toBeInTheDocument();
  });

  it('確認で「削除する」を押すと deleteTag が呼ばれ、確認も編集も閉じる', async () => {
    const user = setupUser();
    await renderPage();
    await openMenu(user, '魔法少女');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(api.deleteTag).toHaveBeenCalledWith(10);
    await waitFor(() => expect(screen.queryByText('タグを編集')).not.toBeInTheDocument());
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('確認で Escape を押すと確認だけ閉じ、編集は開いたまま入力も残る', async () => {
    const user = setupUser();
    await renderPage();
    await user.click(getRowButton('バトル'));
    await user.type(screen.getByPlaceholderText('タグ名'), 'ズ');
    await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    expect(screen.getByText('削除の確認')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(screen.getByText('タグを編集')).toBeInTheDocument();
    expect(screen.getByDisplayValue('バトルズ')).toBeInTheDocument();
    expect(api.deleteTag).not.toHaveBeenCalled();
  });

  it('削除に失敗したら、編集ダイアログの中にエラーを出して開いたままにする', async () => {
    vi.mocked(api.deleteTag).mockRejectedValueOnce(new Error('削除できませんでした'));
    const user = setupUser();
    await renderPage();
    await openMenu(user, 'バトル');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    const alert = await within(getEditDialog()).findByRole('alert');
    expect(alert).toHaveTextContent('削除できませんでした');
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('Error 以外で失敗したら「削除に失敗しました」を出す', async () => {
    vi.mocked(api.deleteTag).mockRejectedValueOnce('boom');
    const user = setupUser();
    await renderPage();
    await openMenu(user, 'バトル');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '削除に失敗しました'
    );
  });

  it('失敗の後に閉じて開き直したとき、前のエラーは残らない', async () => {
    vi.mocked(api.deleteTag).mockRejectedValueOnce(new Error('失敗した'));
    const user = setupUser();
    await renderPage();
    await openMenu(user, 'バトル');
    await user.click(await screen.findByRole('menuitem', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    await within(getEditDialog()).findByRole('alert');

    await user.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText('タグを編集')).not.toBeInTheDocument());
    await user.click(getRowButton('バトル'));
    expect(within(getEditDialog()).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('MasterTagsPage のタグ画像', () => {
  const tagWithIcon: TagDetail = { ...mockTags[0], iconPath: 'tags/10/icon-0123456789ab.png' };

  async function openEdit(name: string, tags: TagDetail[] = [mockTags[0], mockTags[1]]) {
    vi.mocked(api.getAllTagsWithDetails).mockResolvedValue(tags);
    await renderPage();
    await userEvent.click(getRowButton(name));
  }

  function fileInput() {
    return document.querySelector('input[type=file]') as HTMLInputElement;
  }

  const png = () => new File(['x'], 'a.png', { type: 'image/png' });

  it('編集ダイアログには「画像」欄が出る', async () => {
    await openEdit('魔法少女');
    expect(screen.getByText('画像')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ファイルを選ぶ' })).toBeInTheDocument();
  });

  it('追加ダイアログには画像欄が出ない', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: /追加/ }));
    expect(screen.queryByRole('button', { name: 'ファイルを選ぶ' })).toBeNull();
  });

  it('画像だけ変えても保存でき、PUT は呼ばずにアップロードする', async () => {
    await openEdit('魔法少女');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await userEvent.upload(fileInput(), png());
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.uploadTagIcon).toHaveBeenCalledWith(10, expect.any(File)));
    expect(api.updateTag).not.toHaveBeenCalled();
  });

  it('名前と画像を両方変えると PUT のあとに画像を送る', async () => {
    await openEdit('魔法少女');
    const nameInput = screen.getByPlaceholderText('タグ名');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, '魔法少女A');
    await userEvent.upload(fileInput(), png());
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.uploadTagIcon).toHaveBeenCalledTimes(1));
    expect(api.updateTag).toHaveBeenCalledTimes(1);
  });

  it('登録済みの画像を外して保存すると removeTagIcon を呼ぶ', async () => {
    await openEdit('魔法少女', [tagWithIcon, mockTags[1]]);
    await userEvent.click(screen.getByRole('button', { name: '画像を外す' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(api.removeTagIcon).toHaveBeenCalledWith(10));
    expect(api.updateTag).not.toHaveBeenCalled();
  });

  it('画像 API が失敗したら、ダイアログに他の項目は保存済みのエラーを出して開いたままにする', async () => {
    vi.mocked(api.uploadTagIcon).mockRejectedValue(new Error('画像ではありません'));
    await openEdit('魔法少女');
    const nameInput = screen.getByPlaceholderText('タグ名');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, '魔法少女A');
    await userEvent.upload(fileInput(), png());
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('他の項目は保存しました');
    expect(alert).toHaveTextContent('画像ではありません');
    expect(screen.getByText('タグを編集')).toBeInTheDocument();
  });

  it('閉じて開き直すと画像の変更は初期値へ戻る', async () => {
    await openEdit('魔法少女');
    await userEvent.upload(fileInput(), png());
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    await userEvent.click(getRowButton('魔法少女'));
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });
});

describe('MasterTagsPage の行頭サムネ', () => {
  it('各行の先頭に 28px の枠（MasterRowIcon）があり、画像なしはプレースホルダーを出す', async () => {
    await renderPage();
    expect(screen.getAllByTestId('master-row-icon')).toHaveLength(2);
    expect(
      within(getItemByName('魔法少女')).getByTestId('tag-image-placeholder')
    ).toBeInTheDocument();
  });

  it('画像のあるタグは版付き URL の img を出す', async () => {
    vi.mocked(api.getAllTagsWithDetails).mockResolvedValue([
      { ...mockTags[0], iconPath: 'tags/10/icon-0123456789ab.png' },
      mockTags[1]
    ]);
    await renderPage();
    const img = within(getItemByName('魔法少女')).getByTestId('tag-image').querySelector('img');
    expect(img?.getAttribute('src')).toBe('/api/media/tags/10/icon?v=icon-0123456789ab.png');
    expect(
      within(getItemByName('バトル')).queryByTestId('tag-image')?.querySelector('img')
    ).toBeNull();
  });
});

// 行の件数は /tags の作品数と揃える（ゴミ箱・バリアントを除く contentCount）。
// usageCount（全付与）は削除・統合の影響を伝える所でだけ使う
describe('MasterTagsPage の件数', () => {
  const counted: TagDetail[] = [
    { ...mockTags[0], usageCount: 5, contentCount: 1, trashedCount: 4 },
    { ...mockTags[1], usageCount: 2, contentCount: 3, trashedCount: 0 }
  ];

  it('行の件数はゴミ箱を除いた作品数（contentCount）を出す', async () => {
    vi.mocked(api.getAllTagsWithDetails).mockResolvedValue(counted);
    await renderPage();
    expect(within(getItemByName('魔法少女')).getByText(/1件/)).toBeInTheDocument();
    expect(within(getItemByName('魔法少女')).queryByText(/5件/)).not.toBeInTheDocument();
  });

  // contentCount は 魔法少女 1・バトル 3。usageCount（5・2）で並べると逆になる
  it.each([
    ['件数が多い順', 'バトル', '魔法少女'],
    ['件数が少ない順', '魔法少女', 'バトル']
  ])('「%s」は contentCount で並べる', async (label, first, second) => {
    vi.mocked(api.getAllTagsWithDetails).mockResolvedValue(counted);
    const user = setupUser();
    await renderPage();
    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: label }));
    const names = screen
      .getAllByRole('listitem')
      .map((li) => within(li).getByRole('button').textContent ?? '');
    expect(names.findIndex((n) => n.includes(first))).toBeLessThan(
      names.findIndex((n) => n.includes(second))
    );
  });
});
