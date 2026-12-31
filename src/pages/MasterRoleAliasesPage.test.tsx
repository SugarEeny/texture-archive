import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterRoleAliasesPage } from './MasterRoleAliasesPage';
import { api } from '../services/api';
import type { RoleAlias, TermAlias } from '../services/api';

vi.mock('../services/api');
vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({
    platforms: [
      { id: '3', name: 'サイトA', type: 'purchase' },
      { id: '4', name: 'サイトB', type: 'purchase' }
    ],
    creatorTypes: [
      { id: 'author', name: '作者' },
      { id: 'illust', name: 'イラスト' }
    ],
    contentTypes: [
      { id: 'manga', name: '漫画' },
      { id: 'voice', name: '音声作品' }
    ],
    maturityRatings: [
      { id: 'all', name: '全年齢' },
      { id: 'r18', name: 'R18' }
    ],
    refresh: vi.fn(async () => {})
  })
}));

const ROWS: RoleAlias[] = [
  {
    id: 1,
    platformId: 3,
    platform: 'サイトA',
    sourceRole: '作画',
    creatorTypeId: 'illust',
    creatorType: 'イラスト'
  }
];

const TERM_ROWS: TermAlias[] = [
  {
    id: 1,
    platformId: 3,
    platform: 'サイトA',
    kind: 'workFormat',
    sourceTerm: 'コミック',
    targetId: 'manga',
    target: '漫画'
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getRoleAliases).mockResolvedValue(ROWS);
  vi.mocked(api.createRoleAlias).mockResolvedValue(ROWS[0]);
  vi.mocked(api.updateRoleAlias).mockResolvedValue(ROWS[0]);
  vi.mocked(api.deleteRoleAlias).mockResolvedValue(undefined);
  vi.mocked(api.getTermAliases).mockResolvedValue(TERM_ROWS);
  vi.mocked(api.createTermAlias).mockResolvedValue(TERM_ROWS[0]);
  vi.mocked(api.updateTermAlias).mockResolvedValue(TERM_ROWS[0]);
  vi.mocked(api.deleteTermAlias).mockResolvedValue(undefined);
});

async function renderPage() {
  await act(async () => {
    render(<MasterRoleAliasesPage />);
  });
  await screen.findByText('作画 → イラスト');
  return userEvent.setup();
}

const dialog = () => screen.getByRole('dialog');

/** 行そのものが 1 つのボタン（押すと編集ダイアログが開く） */
function rowButton(title: string) {
  const row = screen.getByText(title).closest('[role="listitem"]') as HTMLElement;
  return within(row).getByRole('button');
}

function confirmDialog() {
  return screen.getByText('削除の確認').closest('[role="dialog"]') as HTMLElement;
}

describe('MasterRoleAliasesPage', () => {
  it('対応をプラットフォーム名付きで一覧に出す', async () => {
    await renderPage();
    const row = screen.getByText('作画 → イラスト').closest('[role="listitem"]') as HTMLElement;
    expect(within(row).getByText('サイトA')).toBeInTheDocument();
  });

  it('プラットフォームで絞り込むと getRoleAliases(platformId) で取り直す', async () => {
    const user = await renderPage();
    await user.click(screen.getByRole('combobox', { name: 'プラットフォームで絞り込み' }));
    await user.click(screen.getByRole('option', { name: 'サイトB' }));
    expect(api.getRoleAliases).toHaveBeenLastCalledWith(4);
  });

  it('追加はプラットフォーム / 表記 / 役割を選んで { platformId, sourceRole, creatorTypeId } を送る', async () => {
    const user = await renderPage();
    await user.click(screen.getByRole('button', { name: '追加' }));
    const [platformSelect, roleSelect] = within(dialog()).getAllByRole('combobox');
    await user.click(platformSelect);
    await user.click(screen.getByRole('option', { name: 'サイトB' }));
    await user.type(within(dialog()).getByPlaceholderText('例: イラスト'), 'イラスト担当');
    await user.click(roleSelect);
    await user.click(screen.getByRole('option', { name: 'イラスト' }));
    await user.click(within(dialog()).getByRole('button', { name: '保存する' }));
    expect(api.createRoleAlias).toHaveBeenCalledWith({
      platformId: 4,
      sourceRole: 'イラスト担当',
      creatorTypeId: 'illust'
    });
  });

  // platformId は鍵の一部で変更不可（変えたければ削除して作り直す）。編集では選ばせず body にも載せない
  it('編集は既存の値で開き、platformId を送らない', async () => {
    const user = await renderPage();
    await user.click(rowButton('作画 → イラスト'));
    expect(within(dialog()).getByText(/対応を編集/)).toHaveTextContent('サイトA');
    const input = within(dialog()).getByPlaceholderText('例: イラスト');
    expect(input).toHaveValue('作画');
    expect(within(dialog()).getAllByRole('combobox')).toHaveLength(1);
    await user.clear(input);
    await user.type(input, '作画担当');
    await user.click(within(dialog()).getByRole('button', { name: '保存する' }));
    expect(api.updateRoleAlias).toHaveBeenCalledWith(1, {
      sourceRole: '作画担当',
      creatorTypeId: 'illust'
    });
    expect(vi.mocked(api.updateRoleAlias).mock.calls[0][1]).not.toHaveProperty('platformId');
  });

  it('対応が無ければ溜まり方を案内する', async () => {
    vi.mocked(api.getRoleAliases).mockResolvedValue([]);
    await act(async () => {
      render(<MasterRoleAliasesPage />);
    });
    expect(
      await screen.findByText('対応表はまだありません。取り込みダイアログで選ぶと溜まります')
    ).toBeInTheDocument();
  });
});

describe('MasterRoleAliasesPage - 作品形式・レーティングのタブ（F6c）', () => {
  it('タブを切り替えると getTermAliases({ kind }) が呼ばれる', async () => {
    const user = await renderPage();
    await user.click(screen.getByRole('tab', { name: '作品形式' }));
    await screen.findByText('コミック → 漫画');
    expect(api.getTermAliases).toHaveBeenCalledWith({ kind: 'workFormat', platformId: undefined });

    await user.click(screen.getByRole('tab', { name: 'レーティング' }));
    expect(api.getTermAliases).toHaveBeenLastCalledWith({
      kind: 'ageRating',
      platformId: undefined
    });
  });

  it('作成 body に kind が入る', async () => {
    const user = await renderPage();
    await user.click(screen.getByRole('tab', { name: '作品形式' }));
    await screen.findByText('コミック → 漫画');

    await user.click(screen.getByRole('button', { name: '追加' }));
    const [platformSelect, targetSelect] = within(dialog()).getAllByRole('combobox');
    await user.click(platformSelect);
    await user.click(screen.getByRole('option', { name: 'サイトB' }));
    await user.type(within(dialog()).getByPlaceholderText('例: コミック'), 'ボイス・ASMR');
    await user.click(targetSelect);
    await user.click(screen.getByRole('option', { name: '音声作品' }));
    await user.click(within(dialog()).getByRole('button', { name: '保存する' }));

    expect(api.createTermAlias).toHaveBeenCalledWith({
      platformId: 4,
      kind: 'workFormat',
      sourceTerm: 'ボイス・ASMR',
      targetId: 'voice'
    });
  });

  // platformId / kind は鍵の一部で変更不可。編集では選ばせず body にも載せない
  it('編集 body に platformId / kind が無い', async () => {
    const user = await renderPage();
    await user.click(screen.getByRole('tab', { name: '作品形式' }));
    await screen.findByText('コミック → 漫画');
    await user.click(rowButton('コミック → 漫画'));
    expect(within(dialog()).getAllByRole('combobox')).toHaveLength(1);

    const input = within(dialog()).getByPlaceholderText('例: コミック');
    await user.clear(input);
    await user.type(input, 'コミック（新装版）');
    await user.click(within(dialog()).getByRole('button', { name: '保存する' }));
    expect(api.updateTermAlias).toHaveBeenCalledWith(1, {
      sourceTerm: 'コミック（新装版）',
      targetId: 'manga'
    });
    const body = vi.mocked(api.updateTermAlias).mock.calls[0][1];
    expect(body).not.toHaveProperty('platformId');
    expect(body).not.toHaveProperty('kind');
  });

  it('target が null（マスタから削除済み）の行は id 付きで分かるように表示する', async () => {
    vi.mocked(api.getTermAliases).mockResolvedValue([
      {
        id: 2,
        platformId: 3,
        platform: 'サイトA',
        kind: 'ageRating',
        sourceTerm: '謎の表記',
        targetId: 'ghost',
        target: null
      }
    ]);
    const user = await renderPage();
    await user.click(screen.getByRole('tab', { name: 'レーティング' }));
    expect(await screen.findByText('謎の表記 → （削除済み: ghost）')).toBeInTheDocument();
  });

  it('プラットフォーム絞り込みはタブを切り替えても保持する', async () => {
    const user = await renderPage();
    await user.click(screen.getByRole('combobox', { name: 'プラットフォームで絞り込み' }));
    await user.click(screen.getByRole('option', { name: 'サイトB' }));
    expect(api.getRoleAliases).toHaveBeenLastCalledWith(4);

    await user.click(screen.getByRole('tab', { name: '作品形式' }));
    await screen.findByText('コミック → 漫画');
    expect(api.getTermAliases).toHaveBeenLastCalledWith({ kind: 'workFormat', platformId: 4 });
  });
});

// 役割タブと、作品形式・レーティングのタブ（用語対応表）は同じ形の CRUD。行を押して編集ダイアログを開き、
// 削除はダイアログの中から行う（常に削除できるので、使用中などの理由は無い）
describe.each([
  {
    name: '役割タブ',
    tab: null,
    title: '作画 → イラスト',
    deleteApi: () => vi.mocked(api.deleteRoleAlias),
    deleteArg: 1
  },
  {
    name: '作品形式タブ',
    tab: '作品形式',
    title: 'コミック → 漫画',
    deleteApi: () => vi.mocked(api.deleteTermAlias),
    deleteArg: 1
  }
])(
  'MasterRoleAliasesPage（$name のダイアログ内の削除）',
  ({ tab, title, deleteApi, deleteArg }) => {
    async function open() {
      const user = await renderPage();
      if (tab) await user.click(screen.getByRole('tab', { name: tab }));
      await screen.findByText(title);
      return user;
    }

    async function openConfirm(user: Awaited<ReturnType<typeof open>>) {
      await user.click(rowButton(title));
      await user.click(within(dialog()).getByRole('button', { name: '削除' }));
    }

    it('行をクリックすると編集ダイアログが開き、その行の ID が出る', async () => {
      const user = await open();
      await user.click(rowButton(title));
      expect(within(dialog()).getByText(/対応を編集/)).toBeInTheDocument();
      expect(within(dialog()).getByRole('button', { name: 'ID 1 をコピー' })).toBeInTheDocument();
    });

    it('検索欄に ID を入れると、その ID の行だけが残る', async () => {
      const user = await open();
      const input = screen.getByPlaceholderText('キーワード・ID で絞り込み');
      await user.type(input, '1');
      expect(screen.getByText(title)).toBeInTheDocument();
      await user.type(input, '2');
      expect(screen.queryByText(title)).not.toBeInTheDocument();
    });

    it('一覧の行に「編集」「削除」ボタンは出ない（行が 1 つのボタン）', async () => {
      await open();
      expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
      const row = screen.getByText(title).closest('[role="listitem"]') as HTMLElement;
      expect(within(row).getAllByRole('button')).toHaveLength(1);
    });

    it('追加ダイアログには削除ボタンが出ない（削除する対象が無い）', async () => {
      const user = await open();
      await user.click(screen.getByRole('button', { name: '追加' }));
      expect(within(dialog()).getByText('対応を追加')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    });

    it('編集ダイアログの削除は常に有効で、理由の文は出ない', async () => {
      const user = await open();
      await user.click(rowButton(title));
      const del = within(dialog()).getByRole('button', { name: '削除' });
      expect(del).toBeEnabled();
      expect(within(dialog()).queryByText(/削除できません/)).toBeNull();
    });

    it('削除 → 確認は編集ダイアログの上に重なり、編集は開いたまま', async () => {
      const user = await open();
      await openConfirm(user);
      expect(within(confirmDialog()).getByText(new RegExp(title))).toBeInTheDocument();
      expect(screen.getByText(/対応を編集/)).toBeInTheDocument();
      expect(deleteApi()).not.toHaveBeenCalled();
    });

    it('確認で「削除する」を押すと delete が呼ばれ、確認も編集も閉じる', async () => {
      const user = await open();
      await openConfirm(user);
      await user.click(within(confirmDialog()).getByRole('button', { name: '削除する' }));
      expect(deleteApi()).toHaveBeenCalledWith(deleteArg);
      await waitFor(() => expect(screen.queryByText(/対応を編集/)).not.toBeInTheDocument());
      expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
    });

    it('確認で Escape を押すと確認だけ閉じ、編集は開いたまま入力も残る', async () => {
      const user = await open();
      await user.click(rowButton(title));
      const input = within(dialog()).getAllByRole('textbox')[0];
      await user.type(input, '追記');
      const typed = (input as HTMLInputElement).value;
      await user.click(within(dialog()).getByRole('button', { name: '削除' }));
      expect(screen.getByText('削除の確認')).toBeInTheDocument();

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
      expect(screen.getByText(/対応を編集/)).toBeInTheDocument();
      expect(screen.getByDisplayValue(typed)).toBeInTheDocument();
      expect(deleteApi()).not.toHaveBeenCalled();
    });

    // 以前はページ上部のバナーに出ていた。開いたままのダイアログに隠れて見えなくなるので、ダイアログの中に出す
    it('削除に失敗したら、編集ダイアログの中にエラーを出して開いたままにする', async () => {
      deleteApi().mockRejectedValue(new Error('サーバーの理由'));
      const user = await open();
      await openConfirm(user);
      await user.click(within(confirmDialog()).getByRole('button', { name: '削除する' }));
      expect(await within(dialog()).findByRole('alert')).toHaveTextContent('サーバーの理由');
      expect(screen.getByText(/対応を編集/)).toBeInTheDocument();
      expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
    });

    it('Error 以外で失敗したら「対応の削除に失敗しました」を出す', async () => {
      deleteApi().mockRejectedValue('boom');
      const user = await open();
      await openConfirm(user);
      await user.click(within(confirmDialog()).getByRole('button', { name: '削除する' }));
      expect(await within(dialog()).findByRole('alert')).toHaveTextContent(
        '対応の削除に失敗しました'
      );
    });

    it('失敗の後に閉じて開き直したとき、前のエラーは残らない', async () => {
      deleteApi().mockRejectedValue(new Error('失敗した'));
      const user = await open();
      await openConfirm(user);
      await user.click(within(confirmDialog()).getByRole('button', { name: '削除する' }));
      await within(dialog()).findByRole('alert');

      await user.click(within(dialog()).getByRole('button', { name: 'キャンセル' }));
      await waitFor(() => expect(screen.queryByText(/対応を編集/)).not.toBeInTheDocument());
      await user.click(rowButton(title));
      expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument();
    });
  }
);
