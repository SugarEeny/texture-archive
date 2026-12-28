import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminUsersPage from './AdminUsersPage';
import { useUsers } from '../hooks/useUsers';
import { useAuth } from '../contexts/AuthContext';
import type { ManagedUser } from '../services/api';

vi.mock('../hooks/useUsers');
vi.mock('../contexts/AuthContext');
vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({
    maturityRatings: [
      { id: 'all', name: '全年齢' },
      { id: 'r18', name: 'R18' }
    ]
  })
}));

const makeUser = (over: Partial<ManagedUser> = {}): ManagedUser => ({
  id: 'u1',
  username: 'alice',
  role: 'user',
  disabledAt: null,
  maturityAllows: [],
  allowUnratedContent: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over
});

const updateUser = vi.fn();
const deleteUser = vi.fn();
const createUser = vi.fn();

const setUsers = (users: ManagedUser[]) => {
  vi.mocked(useUsers).mockReturnValue({
    users,
    isLoading: false,
    createUser,
    updateUser,
    deleteUser
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  updateUser.mockResolvedValue(undefined);
  deleteUser.mockResolvedValue(undefined);
  createUser.mockResolvedValue(undefined);
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 'admin1', username: 'root', role: 'admin' },
    isAdmin: true,
    loading: false,
    needsSetup: false,
    login: vi.fn(),
    logout: vi.fn(),
    completeSetup: vi.fn()
  });
  setUsers([makeUser(), makeUser({ id: 'admin1', username: 'root', role: 'admin' })]);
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
  return screen.getByText('ユーザーを編集').closest('[role="dialog"]') as HTMLElement;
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

describe('AdminUsersPage', () => {
  it('ユーザー一覧と権限バッジを表示する', () => {
    render(<AdminUsersPage />);
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(screen.getByText('root')).toBeInTheDocument();
    expect(screen.getByText('管理者')).toBeInTheDocument();
    expect(screen.getByText('一般')).toBeInTheDocument();
  });

  it('自分自身の行には（自分）が付く', () => {
    render(<AdminUsersPage />);
    expect(screen.getByText('（自分）')).toBeInTheDocument();
  });

  it('視聴制限ありのユーザーにはバッジが出る', () => {
    setUsers([makeUser({ maturityAllows: ['all'] })]);
    render(<AdminUsersPage />);
    expect(screen.getByText('視聴制限')).toBeInTheDocument();
  });
});

describe('AdminUsersPage（行クリックと「⋯」）', () => {
  it('行をクリックすると編集モーダルが開く', async () => {
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    await user.click(getRowButton('alice'));
    expect(screen.getByText('ユーザーを編集')).toBeInTheDocument();
    expect(screen.getByDisplayValue('alice')).toBeInTheDocument();
  });

  it('一覧の行に「編集」「削除」「無効化」「有効化」「視聴制限」ボタンは出ない（行が 1 つのボタン）', () => {
    render(<AdminUsersPage />);
    for (const name of ['編集', '削除', '無効化', '有効化', '視聴制限']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(within(getItemByName('alice')).getAllByRole('button')).toHaveLength(1);
  });

  it('追加モーダルには「⋯」も削除も出ない（操作する対象が無い）', async () => {
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    await user.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('ユーザーを追加')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('編集ダイアログの左に「⋯」が出て、削除ボタンは直置きされない', async () => {
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    await user.click(getRowButton('alice'));
    const dialog = within(getEditDialog());
    expect(dialog.getByRole('button', { name: 'その他の操作' })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('メニューは「視聴制限…」「無効化」と、区切り線の下の「削除」', async () => {
    const user = setupUser();
    render(<AdminUsersPage />);
    await openMenu(user, 'alice');
    const restriction = await screen.findByRole('menuitem', { name: '視聴制限…' });
    const disable = screen.getByRole('menuitem', { name: '無効化' });
    const del = screen.getByRole('menuitem', { name: '削除' });
    const separator = screen.getByRole('separator');
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(restriction, disable)).toBe(true);
    expect(follows(disable, separator)).toBe(true);
    expect(follows(separator, del)).toBe(true);
    expect(restriction.querySelector('svg')).not.toBeNull();
    expect(disable.querySelector('svg')).not.toBeNull();
    expect(screen.queryByRole('menuitem', { name: '有効化' })).not.toBeInTheDocument();
  });

  it('無効化済みのユーザーのメニューは「有効化」', async () => {
    setUsers([makeUser({ disabledAt: '2026-02-01T00:00:00.000Z' })]);
    const user = setupUser();
    render(<AdminUsersPage />);
    expect(screen.getByText('無効')).toBeInTheDocument();
    await openMenu(user, 'alice');
    expect(await screen.findByRole('menuitem', { name: '有効化' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: '無効化' })).not.toBeInTheDocument();
  });

  it('「無効化」を選ぶと disabled: true を送り、編集ダイアログが閉じる', async () => {
    const user = setupUser();
    render(<AdminUsersPage />);
    await openMenu(user, 'alice');
    await user.click(await screen.findByRole('menuitem', { name: '無効化' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', { disabled: true }));
    await waitFor(() => expect(screen.queryByText('ユーザーを編集')).not.toBeInTheDocument());
  });

  it('「有効化」を選ぶと disabled: false を送り、編集ダイアログが閉じる', async () => {
    setUsers([makeUser({ disabledAt: '2026-02-01T00:00:00.000Z' })]);
    const user = setupUser();
    render(<AdminUsersPage />);
    await openMenu(user, 'alice');
    await user.click(await screen.findByRole('menuitem', { name: '有効化' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', { disabled: false }));
    await waitFor(() => expect(screen.queryByText('ユーザーを編集')).not.toBeInTheDocument());
  });

  // 「最後の管理者は降格・無効化・削除できません」等を握りつぶすと、
  // 操作が無反応に見えて原因が分からなくなる。開いたままのダイアログの外に出しても隠れて見えないので、ダイアログの中に出す
  it('サーバーが 409 を返したらメッセージを編集ダイアログの中に出し、開いたままにする', async () => {
    updateUser.mockRejectedValueOnce(new Error('最後の管理者は降格・無効化・削除できません'));
    const user = setupUser();
    render(<AdminUsersPage />);
    await openMenu(user, 'alice');
    await user.click(await screen.findByRole('menuitem', { name: '無効化' }));
    const alert = await within(getEditDialog()).findByRole('alert');
    expect(alert).toHaveTextContent('最後の管理者は降格・無効化・削除できません');
    expect(screen.getByText('ユーザーを編集')).toBeInTheDocument();
    // ページ上部のバナーには出さない（二重に出さない）
    expect(screen.getAllByText('最後の管理者は降格・無効化・削除できません')).toHaveLength(1);
  });

  // 自分自身の無効化・降格はサーバーも 409 で止める。押してから断られるより、押せない理由を先に見せる
  describe('自分の行では無効化と権限の変更をできない', () => {
    const SELF_DISABLE = '自分自身は無効化できません';

    it('自分の行の「無効化」は aria-disabled で理由が項目の中に出て、選んでも何も起きずメニューも閉じない', async () => {
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'root');
      const item = await screen.findByRole('menuitem', { name: /無効化/ });
      expect(item).toHaveAttribute('aria-disabled', 'true');
      expect(within(item).getByText(SELF_DISABLE)).toBeInTheDocument();

      await user.click(item);
      expect(updateUser).not.toHaveBeenCalled();
      expect(screen.getByRole('menu')).toBeInTheDocument();
      expect(screen.getByText('ユーザーを編集')).toBeInTheDocument();
    });

    it('自分の行でも「視聴制限…」は今までどおり選べる', async () => {
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'root');
      expect(await screen.findByRole('menuitem', { name: '視聴制限…' })).not.toHaveAttribute(
        'aria-disabled'
      );
    });

    it('他人の行の「無効化」は押せて、理由も出ない', async () => {
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'alice');
      const item = await screen.findByRole('menuitem', { name: '無効化' });
      expect(item).not.toHaveAttribute('aria-disabled');
      expect(screen.queryByText(SELF_DISABLE)).not.toBeInTheDocument();
    });

    it('自分が無効化済みで「有効化」が出る場合は、押せる（止めるのは無効化だけ）', async () => {
      setUsers([
        makeUser({
          id: 'admin1',
          username: 'root',
          role: 'admin',
          disabledAt: '2026-02-01T00:00:00.000Z'
        })
      ]);
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'root');
      expect(await screen.findByRole('menuitem', { name: '有効化' })).not.toHaveAttribute(
        'aria-disabled'
      );
    });

    it('自分を編集するとき、権限は無効で「自分自身の権限は変更できません」が出る', async () => {
      const user = userEvent.setup();
      render(<AdminUsersPage />);
      await user.click(getRowButton('root'));
      expect(within(getEditDialog()).getByRole('combobox')).toBeDisabled();
      expect(
        within(getEditDialog()).getByText('自分自身の権限は変更できません')
      ).toBeInTheDocument();
    });

    it('他人を編集するときは、権限を変えられる', async () => {
      const user = userEvent.setup();
      render(<AdminUsersPage />);
      await user.click(getRowButton('alice'));
      expect(within(getEditDialog()).getByRole('combobox')).toBeEnabled();
      expect(
        within(getEditDialog()).queryByText('自分自身の権限は変更できません')
      ).not.toBeInTheDocument();
    });

    it('追加ダイアログの権限は常に変えられる', async () => {
      const user = userEvent.setup();
      render(<AdminUsersPage />);
      await user.click(screen.getByRole('button', { name: '追加' }));
      expect(screen.getByRole('combobox')).toBeEnabled();
    });
  });

  it('Error 以外で失敗したら、操作に応じた既定の文言を出す', async () => {
    updateUser.mockRejectedValueOnce('boom');
    const user = setupUser();
    render(<AdminUsersPage />);
    await openMenu(user, 'alice');
    await user.click(await screen.findByRole('menuitem', { name: '無効化' }));
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '無効化に失敗しました'
    );
  });

  it('失敗の後に閉じて開き直したとき、前のエラーは残らない', async () => {
    updateUser.mockRejectedValueOnce(new Error('失敗した'));
    const user = setupUser();
    render(<AdminUsersPage />);
    await openMenu(user, 'alice');
    await user.click(await screen.findByRole('menuitem', { name: '無効化' }));
    await within(getEditDialog()).findByRole('alert');

    await user.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText('ユーザーを編集')).not.toBeInTheDocument());
    await user.click(getRowButton('alice'));
    expect(within(getEditDialog()).queryByRole('alert')).not.toBeInTheDocument();
  });

  // 保存の失敗（最後の管理者の降格が 409 等）は、開いたままのダイアログの中に出す。
  // ページ上部のバナーに出すと、ダイアログと背景の裏に隠れて見えない
  describe('保存の失敗はダイアログの中に出る', () => {
    const LAST_ADMIN = '最後の管理者は降格・無効化・削除できません';

    it('編集の保存で 409 → 編集ダイアログの中に出て、開いたまま・入力も残り、ページ上部には出ない', async () => {
      updateUser.mockRejectedValueOnce(new Error(LAST_ADMIN));
      const user = setupUser();
      render(<AdminUsersPage />);
      await user.click(getRowButton('root'));
      await user.type(screen.getByDisplayValue('root'), '2');
      await user.click(within(getEditDialog()).getByRole('button', { name: '保存する' }));

      const alert = await within(getEditDialog()).findByRole('alert');
      expect(alert).toHaveTextContent(LAST_ADMIN);
      expect(screen.getByDisplayValue('root2')).toBeInTheDocument();
      // 画面全体で 1 つだけ（ページ上部のバナーと二重に出さない）
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(screen.getAllByText(LAST_ADMIN)).toHaveLength(1);
    });

    it('編集の保存で失敗したあと閉じて開き直すと、前のエラーは残らない', async () => {
      updateUser.mockRejectedValueOnce(new Error(LAST_ADMIN));
      const user = setupUser();
      render(<AdminUsersPage />);
      await user.click(getRowButton('root'));
      await user.type(screen.getByDisplayValue('root'), '2');
      await user.click(within(getEditDialog()).getByRole('button', { name: '保存する' }));
      await within(getEditDialog()).findByRole('alert');

      await user.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
      await waitFor(() => expect(screen.queryByText('ユーザーを編集')).not.toBeInTheDocument());
      await user.click(getRowButton('root'));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('追加の保存が失敗 → 追加ダイアログの中に出て、開いたまま・入力も残る', async () => {
      createUser.mockRejectedValueOnce(new Error('このユーザー名は既に使われています'));
      const user = setupUser();
      render(<AdminUsersPage />);
      await user.click(screen.getByRole('button', { name: '追加' }));
      await user.type(screen.getByPlaceholderText('ログイン名'), 'bob');
      await user.type(screen.getByPlaceholderText('8文字以上'), 'password123');
      const addDialog = () =>
        screen.getByText('ユーザーを追加').closest('[role="dialog"]') as HTMLElement;
      await user.click(within(addDialog()).getByRole('button', { name: '保存する' }));

      const alert = await within(addDialog()).findByRole('alert');
      expect(alert).toHaveTextContent('このユーザー名は既に使われています');
      expect(screen.getByDisplayValue('bob')).toBeInTheDocument();
      expect(screen.getAllByRole('alert')).toHaveLength(1);
    });

    it('視聴制限の保存が失敗 → 視聴制限ダイアログの中に出て、開いたままにする', async () => {
      updateUser.mockRejectedValueOnce(new Error('保存できませんでした'));
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'alice');
      await user.click(await screen.findByRole('menuitem', { name: '視聴制限…' }));
      await user.click(await screen.findByLabelText('全年齢'));
      await user.click(screen.getByRole('button', { name: '保存する' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('保存できませんでした');
      // 視聴制限ダイアログの中にあり、ダイアログは開いたまま
      expect(alert.closest('[role="dialog"]')).toContainElement(
        screen.getByText('alice が閲覧できるレーティングを選びます。')
      );
      expect(screen.getAllByRole('alert')).toHaveLength(1);
    });

    it('成功したときはダイアログが閉じてエラーも出ない', async () => {
      const user = setupUser();
      render(<AdminUsersPage />);
      await user.click(getRowButton('alice'));
      await user.type(screen.getByDisplayValue('alice'), '2');
      await user.click(within(getEditDialog()).getByRole('button', { name: '保存する' }));

      await waitFor(() => expect(screen.queryByText('ユーザーを編集')).not.toBeInTheDocument());
      expect(updateUser).toHaveBeenCalledWith(
        'u1',
        expect.objectContaining({ username: 'alice2' })
      );
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('視聴制限', () => {
    it('「視聴制限…」を選ぶと、編集が閉じて視聴制限ダイアログが開く', async () => {
      setUsers([makeUser()]);
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'alice');
      await user.click(await screen.findByRole('menuitem', { name: '視聴制限…' }));
      expect(
        await screen.findByText('alice が閲覧できるレーティングを選びます。')
      ).toBeInTheDocument();
      // 視聴制限は編集ダイアログを閉じてから開く（未保存の入力は捨てる）
      await waitFor(() => expect(screen.queryByText('ユーザーを編集')).not.toBeInTheDocument());
    });

    it('視聴制限ダイアログから許可レーティングを保存できる', async () => {
      const user = setupUser();
      setUsers([makeUser()]);
      render(<AdminUsersPage />);

      await openMenu(user, 'alice');
      await user.click(await screen.findByRole('menuitem', { name: '視聴制限…' }));
      await user.click(await screen.findByLabelText('全年齢'));
      await user.click(screen.getByRole('button', { name: '保存する' }));

      await waitFor(() =>
        expect(updateUser).toHaveBeenCalledWith('u1', {
          maturityAllows: ['all'],
          allowUnratedContent: false
        })
      );
    });
  });

  describe('削除', () => {
    it('自分自身は、削除が aria-disabled で理由の文が項目の中に出て、選んでも確認は開かない', async () => {
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'root');
      const del = await screen.findByRole('menuitem', { name: /削除/ });
      expect(del).toHaveAttribute('aria-disabled', 'true');
      expect(within(del).getByText('自分自身は削除できません')).toBeInTheDocument();
      // 使用件数の仕組みを流用していた頃は「1件の作品で使用中…」と誤った理由が出ていた
      expect(within(del).queryByText(/件の作品で使用中/)).not.toBeInTheDocument();
      await user.click(del);
      expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
      expect(deleteUser).not.toHaveBeenCalled();
    });

    it('他のユーザーは、メニューの削除が有効（理由は出ない）', async () => {
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'alice');
      const del = await screen.findByRole('menuitem', { name: '削除' });
      expect(del).not.toHaveAttribute('aria-disabled');
    });

    it('メニューの削除 → 確認は編集ダイアログの上に重なり、編集は開いたまま', async () => {
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'alice');
      await user.click(await screen.findByRole('menuitem', { name: '削除' }));
      expect(within(getConfirmDialog()).getByText(/「alice」/)).toBeInTheDocument();
      expect(screen.getByText('ユーザーを編集')).toBeInTheDocument();
      expect(deleteUser).not.toHaveBeenCalled();
    });

    it('確認で「削除する」を押すと deleteUser が呼ばれ、確認も編集も閉じる', async () => {
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'alice');
      await user.click(await screen.findByRole('menuitem', { name: '削除' }));
      await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
      expect(deleteUser).toHaveBeenCalledWith('u1');
      await waitFor(() => expect(screen.queryByText('ユーザーを編集')).not.toBeInTheDocument());
      expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
    });

    it('確認で Escape を押すと確認だけ閉じ、編集は開いたまま入力も残る', async () => {
      const user = setupUser();
      render(<AdminUsersPage />);
      await user.click(getRowButton('alice'));
      await user.type(screen.getByDisplayValue('alice'), '2');
      await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
      await user.click(await screen.findByRole('menuitem', { name: '削除' }));
      expect(screen.getByText('削除の確認')).toBeInTheDocument();

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
      expect(screen.getByText('ユーザーを編集')).toBeInTheDocument();
      expect(screen.getByDisplayValue('alice2')).toBeInTheDocument();
      expect(deleteUser).not.toHaveBeenCalled();
    });

    it('削除の 409（最後の管理者など）は、編集ダイアログの中に出て開いたままにする', async () => {
      deleteUser.mockRejectedValueOnce(new Error('最後の管理者は降格・無効化・削除できません'));
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'alice');
      await user.click(await screen.findByRole('menuitem', { name: '削除' }));
      await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
      const alert = await within(getEditDialog()).findByRole('alert');
      expect(alert).toHaveTextContent('最後の管理者は降格・無効化・削除できません');
      expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
    });

    it('Error 以外で失敗したら「削除に失敗しました」を出す', async () => {
      deleteUser.mockRejectedValueOnce('boom');
      const user = setupUser();
      render(<AdminUsersPage />);
      await openMenu(user, 'alice');
      await user.click(await screen.findByRole('menuitem', { name: '削除' }));
      await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
      expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
        '削除に失敗しました'
      );
    });
  });
});
