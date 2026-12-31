import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterCreatorTypesPage } from './MasterCreatorTypesPage';
import { api } from '../services/api';
import { ApiError } from '../services/apiFetch';
import type { CreatorTypeWithUsage } from '../services/api';

vi.mock('../services/api');
vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({ refresh: vi.fn(async () => {}) })
}));

const BUILTIN = ['author', 'scenario', 'illust', 'voice', 'music'].map((id, i) => ({
  id,
  name: `既定${i}`,
  builtin: true,
  usageCount: i,
  aliasCount: 0
}));
const ROWS: CreatorTypeWithUsage[] = [
  ...BUILTIN,
  { id: 'colorist', name: '彩色', builtin: false, usageCount: 0, aliasCount: 2 }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getCreatorTypes).mockResolvedValue(ROWS);
  vi.mocked(api.createCreatorType).mockResolvedValue({
    id: 'producer',
    name: 'プロデュース',
    builtin: false,
    usageCount: 0,
    aliasCount: 0
  });
  vi.mocked(api.updateCreatorType).mockResolvedValue(ROWS[5]);
  vi.mocked(api.deleteCreatorType).mockResolvedValue(undefined);
});

async function renderPage() {
  await act(async () => {
    render(<MasterCreatorTypesPage />);
  });
  await screen.findByText('彩色');
  return userEvent.setup();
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
  return screen.getByText(/役割を編集/).closest('[role="dialog"]') as HTMLElement;
}

function getConfirmDialog() {
  return screen.getByText('削除の確認').closest('[role="dialog"]') as HTMLElement;
}

/** 編集ダイアログの「削除」→ 確認の「削除する」まで進める */
async function deleteFromDialog(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(getRowButton(name));
  await user.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
  await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
}

describe('MasterCreatorTypesPage', () => {
  it('一覧を出し、起動時投入の 5 種に「既定」バッジを付ける', async () => {
    await renderPage();
    expect(screen.getAllByText('既定')).toHaveLength(5);
    expect(within(getItemByName('彩色')).queryByText('既定')).not.toBeInTheDocument();
    // 対応表からの参照数は補助表示
    expect(within(getItemByName('彩色')).getByText(/対応表 2 件/)).toBeInTheDocument();
  });

  it('追加ダイアログには ID と名前があり、送信 body は { id, name }', async () => {
    const user = await renderPage();
    await user.click(screen.getByRole('button', { name: '追加' }));
    await user.type(screen.getByPlaceholderText('producer'), 'producer');
    await user.type(screen.getByPlaceholderText('プロデュース'), 'プロデュース');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.createCreatorType).toHaveBeenCalledWith({ id: 'producer', name: 'プロデュース' });
  });

  // id は作成後に変更できない（サーバも body に id があれば 400）
  it('編集ダイアログの ID は見るだけで（コピーできる）、名前だけを送る', async () => {
    const user = await renderPage();
    await user.click(getRowButton('彩色'));
    expect(screen.getByRole('button', { name: 'ID colorist をコピー' })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('producer')).not.toBeInTheDocument();
    const nameInput = screen.getByPlaceholderText('プロデュース');
    expect(nameInput).toHaveValue('彩色');
    await user.clear(nameInput);
    await user.type(nameInput, '色彩');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.updateCreatorType).toHaveBeenCalledWith('colorist', { name: '色彩' });
  });

  it('不正な ID はエラーを出して送信しない', async () => {
    const user = await renderPage();
    await user.click(screen.getByRole('button', { name: '追加' }));
    await user.type(screen.getByPlaceholderText('producer'), 'Producer!');
    await user.type(screen.getByPlaceholderText('プロデュース'), 'x');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      '英小文字・数字・ハイフンのみ、32 文字まで'
    );
    expect(api.createCreatorType).not.toHaveBeenCalled();
  });

  it('行をクリックすると編集ダイアログが開く', async () => {
    const user = await renderPage();
    await user.click(getRowButton('彩色'));
    expect(getEditDialog()).toBeInTheDocument();
  });

  it('一覧の行に「編集」「削除」ボタンは出ない（行が 1 つのボタン）', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(within(getItemByName('彩色')).getAllByRole('button')).toHaveLength(1);
  });

  it('追加ダイアログには削除ボタンが出ない（削除する対象が無い）', async () => {
    const user = await renderPage();
    await user.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('役割を追加')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });
});

describe('MasterCreatorTypesPage（ダイアログ内の削除）', () => {
  it('使われていない非既定の役割は、編集ダイアログの削除が有効', async () => {
    const user = await renderPage();
    await user.click(getRowButton('彩色'));
    const dialog = within(getEditDialog());
    expect(dialog.getByRole('button', { name: '削除' })).toBeEnabled();
    expect(dialog.queryByText(/削除できません/)).toBeNull();
  });

  it('既定の役割は削除が disabled で、理由の文が出る', async () => {
    const user = await renderPage();
    await user.click(getRowButton('既定0'));
    const dialog = within(getEditDialog());
    const del = dialog.getByRole('button', { name: '削除' });
    expect(del).toBeDisabled();
    expect(del).toHaveAccessibleDescription('起動時に投入される役割は削除できません');
    expect(dialog.getByText('起動時に投入される役割は削除できません')).toBeInTheDocument();
  });

  // 既定の役割は使用件数もあるが、より根本的な理由（起動時投入）を先に見せる
  it('既定で使用中の役割は、使用件数より「起動時投入」の理由を出す', async () => {
    const user = await renderPage();
    await user.click(getRowButton('既定3'));
    expect(
      within(getEditDialog()).getByRole('button', { name: '削除' })
    ).toHaveAccessibleDescription('起動時に投入される役割は削除できません');
  });

  it('既定でない役割が使用中なら、使用件数の理由で disabled になる', async () => {
    vi.mocked(api.getCreatorTypes).mockResolvedValue([
      { id: 'colorist', name: '彩色', builtin: false, usageCount: 3, aliasCount: 0 }
    ]);
    const user = await renderPage();
    await user.click(getRowButton('彩色'));
    const del = within(getEditDialog()).getByRole('button', { name: '削除' });
    expect(del).toBeDisabled();
    expect(del).toHaveAccessibleDescription('3件の作品で使用中のため削除できません');
  });

  it('削除 → 確認は編集ダイアログの上に重なり、編集は開いたまま', async () => {
    const user = await renderPage();
    await user.click(getRowButton('彩色'));
    await user.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    expect(within(getConfirmDialog()).getByText(/「彩色」/)).toBeInTheDocument();
    expect(getEditDialog()).toBeInTheDocument();
    expect(api.deleteCreatorType).not.toHaveBeenCalled();
  });

  it('確認で「削除する」を押すと deleteCreatorType が呼ばれ、確認も編集も閉じる', async () => {
    const user = await renderPage();
    await deleteFromDialog(user, '彩色');
    expect(api.deleteCreatorType).toHaveBeenCalledWith('colorist');
    await waitFor(() => expect(screen.queryByText(/役割を編集/)).not.toBeInTheDocument());
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('確認で Escape を押すと確認だけ閉じ、編集は開いたまま入力も残る', async () => {
    const user = await renderPage();
    await user.click(getRowButton('彩色'));
    await user.type(screen.getByDisplayValue('彩色'), '2');
    await user.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    expect(screen.getByText('削除の確認')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(getEditDialog()).toBeInTheDocument();
    expect(screen.getByDisplayValue('彩色2')).toBeInTheDocument();
    expect(api.deleteCreatorType).not.toHaveBeenCalled();
  });

  // 以前はページ上部のバナーに出ていた。ダイアログの外に出ると、開いたままのダイアログに隠れて見えない
  it('削除の 409（使用中）は使用件数を文言にして、編集ダイアログの中に出す', async () => {
    vi.mocked(api.deleteCreatorType).mockRejectedValue(
      new ApiError(409, '使用中のため削除できません', { usageCount: 2, aliasCount: 1 })
    );
    const user = await renderPage();
    await deleteFromDialog(user, '彩色');
    const alert = await within(getEditDialog()).findByRole('alert');
    expect(alert).toHaveTextContent('2 件の作品と 1 件の対応表で使われているため削除できません');
    expect(getEditDialog()).toBeInTheDocument();
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('削除の 409（対応表だけが参照）も対応表の件数を文言にする', async () => {
    vi.mocked(api.deleteCreatorType).mockRejectedValue(
      new ApiError(409, '使用中のため削除できません', { aliasCount: 2 })
    );
    const user = await renderPage();
    await deleteFromDialog(user, '彩色');
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '2 件の対応表で使われているため削除できません'
    );
  });

  it('削除の 409（起動時投入）は「起動時に投入される役割は削除できません」を出す', async () => {
    vi.mocked(api.deleteCreatorType).mockRejectedValue(
      new ApiError(409, 'builtin', { builtin: true })
    );
    const user = await renderPage();
    await deleteFromDialog(user, '彩色');
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '起動時に投入される役割は削除できません'
    );
  });

  it('409 以外の Error は message、Error 以外は「削除に失敗しました」を出す', async () => {
    vi.mocked(api.deleteCreatorType).mockRejectedValueOnce(new Error('接続できません'));
    const user = await renderPage();
    await deleteFromDialog(user, '彩色');
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent('接続できません');

    vi.mocked(api.deleteCreatorType).mockRejectedValueOnce('boom');
    await user.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    await user.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    await waitFor(() =>
      expect(within(getEditDialog()).getByRole('alert')).toHaveTextContent('削除に失敗しました')
    );
  });

  it('失敗の後に閉じて開き直したとき、前のエラーは残らない', async () => {
    vi.mocked(api.deleteCreatorType).mockRejectedValue(new Error('失敗した'));
    const user = await renderPage();
    await deleteFromDialog(user, '彩色');
    await within(getEditDialog()).findByRole('alert');

    await user.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText(/役割を編集/)).not.toBeInTheDocument());
    await user.click(getRowButton('彩色'));
    expect(within(getEditDialog()).queryByRole('alert')).not.toBeInTheDocument();
  });
});
