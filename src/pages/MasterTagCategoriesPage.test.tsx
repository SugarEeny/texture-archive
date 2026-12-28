import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterTagCategoriesPage } from './MasterTagCategoriesPage';
import { api } from '../services/api';
import type { TagCategoryWithCount } from '../services/api';

vi.mock('../services/api');
// CSV ボタンが useAuth を読む。ページテストは AuthProvider で包んでいないのでモックする
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAdmin: true }) }));

const mockCategories: TagCategoryWithCount[] = [
  { id: 1, name: 'キャラクター', tagCount: 2 },
  { id: 2, name: 'ジャンル', tagCount: 0 }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getTagCategoriesWithCount).mockResolvedValue(mockCategories);
  vi.mocked(api.getAllTagsWithDetails).mockResolvedValue([]);
  vi.mocked(api.createTagCategory).mockResolvedValue({ id: 3, name: '新カテゴリ', tagCount: 0 });
  vi.mocked(api.updateTagCategory).mockResolvedValue(undefined);
  vi.mocked(api.deleteTagCategory).mockResolvedValue(undefined);
});

async function renderPage() {
  await act(async () => {
    render(<MasterTagCategoriesPage />);
  });
  await screen.findByText('キャラクター');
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
  return screen.getByText('カテゴリーを編集').closest('[role="dialog"]') as HTMLElement;
}

function getConfirmDialog() {
  return screen.getByText('削除の確認').closest('[role="dialog"]') as HTMLElement;
}

describe('MasterTagCategoriesPage', () => {
  it('isLoading=true のときスピナーが表示される', async () => {
    vi.mocked(api.getTagCategoriesWithCount).mockImplementation(() => new Promise(() => {}));
    vi.mocked(api.getAllTagsWithDetails).mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<MasterTagCategoriesPage />);
    });
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('isLoading=true のとき「データがありません」が表示されない', async () => {
    vi.mocked(api.getTagCategoriesWithCount).mockImplementation(() => new Promise(() => {}));
    vi.mocked(api.getAllTagsWithDetails).mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<MasterTagCategoriesPage />);
    });
    expect(screen.queryByText('データがありません')).not.toBeInTheDocument();
  });

  it('カテゴリー一覧が表示される', async () => {
    await renderPage();
    expect(screen.getByText('キャラクター')).toBeInTheDocument();
    expect(screen.getByText('ジャンル')).toBeInTheDocument();
  });

  it('タグ件数が表示される', async () => {
    await renderPage();
    expect(screen.getByText(/2件/)).toBeInTheDocument();
    expect(screen.getByText(/0件/)).toBeInTheDocument();
  });

  it('追加ボタンで追加モーダルが開く', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('カテゴリーを追加')).toBeInTheDocument();
  });

  it('外側コンテナが safe-area フラッシュクラスを持つ', () => {
    const { container } = render(<MasterTagCategoriesPage />);
    expect(container.firstElementChild?.className ?? '').toContain('safe-area-inset-left');
  });

  it('ヘッダーに CSV ボタンが出る', () => {
    render(<MasterTagCategoriesPage />);
    expect(screen.getByRole('button', { name: 'CSV' })).toBeInTheDocument();
  });

  it('行をクリックすると編集モーダルが開く', async () => {
    await renderPage();
    await userEvent.click(getRowButton('キャラクター'));
    expect(screen.getByText('カテゴリーを編集')).toBeInTheDocument();
    expect(screen.getByDisplayValue('キャラクター')).toBeInTheDocument();
  });

  it('一覧の行に「編集」「削除」ボタンは出ない（行が 1 つのボタン）', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(within(getItemByName('ジャンル')).getAllByRole('button')).toHaveLength(1);
  });
});

describe('MasterTagCategoriesPage（ダイアログ内の削除）', () => {
  it('追加モーダルには削除ボタンが出ない（削除する対象が無い）', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('カテゴリーを追加')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('タグ件数 0 のカテゴリーは、編集ダイアログの削除ボタンが有効', async () => {
    await renderPage();
    await userEvent.click(getRowButton('ジャンル'));
    const del = within(getEditDialog()).getByRole('button', { name: '削除' });
    expect(del).toBeEnabled();
    expect(within(getEditDialog()).queryByText(/使用中のため削除できません/)).toBeNull();
  });

  it('タグ件数 > 0 のカテゴリーは、削除が disabled で理由の文が出る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('キャラクター'));
    const dialog = within(getEditDialog());
    const del = dialog.getByRole('button', { name: '削除' });
    expect(del).toBeDisabled();
    expect(del).toHaveAccessibleDescription('2件のタグで使用中のため削除できません');
    expect(dialog.getByText('2件のタグで使用中のため削除できません')).toBeInTheDocument();
  });

  it('削除 → 確認は編集ダイアログの上に重なり、編集は開いたまま', async () => {
    await renderPage();
    await userEvent.click(getRowButton('ジャンル'));
    await userEvent.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    expect(screen.getByText('削除の確認')).toBeInTheDocument();
    expect(within(getConfirmDialog()).getByText(/「ジャンル」/)).toBeInTheDocument();
    expect(screen.getByText('カテゴリーを編集')).toBeInTheDocument();
    expect(api.deleteTagCategory).not.toHaveBeenCalled();
  });

  it('確認で「削除する」を押すと削除され、確認も編集も閉じる', async () => {
    await renderPage();
    await userEvent.click(getRowButton('ジャンル'));
    await userEvent.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    await userEvent.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(api.deleteTagCategory).toHaveBeenCalledWith(2);
    await waitFor(() => expect(screen.queryByText('カテゴリーを編集')).not.toBeInTheDocument());
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('確認で Escape を押すと確認だけ閉じ、編集は開いたまま入力も残る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('ジャンル'));
    const input = screen.getByDisplayValue('ジャンル');
    await userEvent.type(input, 'ズ');
    await userEvent.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    expect(screen.getByText('削除の確認')).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(screen.getByText('カテゴリーを編集')).toBeInTheDocument();
    expect(screen.getByDisplayValue('ジャンルズ')).toBeInTheDocument();
    expect(api.deleteTagCategory).not.toHaveBeenCalled();
  });

  it('確認で「キャンセル」を押しても編集は開いたまま', async () => {
    await renderPage();
    await userEvent.click(getRowButton('ジャンル'));
    await userEvent.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    await userEvent.click(within(getConfirmDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(screen.getByText('カテゴリーを編集')).toBeInTheDocument();
    expect(api.deleteTagCategory).not.toHaveBeenCalled();
  });

  it('削除に失敗したら、編集ダイアログの中にエラーを出して開いたままにする', async () => {
    vi.mocked(api.deleteTagCategory).mockRejectedValue(new Error('使用中のカテゴリーです'));
    await renderPage();
    await userEvent.click(getRowButton('ジャンル'));
    await userEvent.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    await userEvent.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    const alert = await within(getEditDialog()).findByRole('alert');
    expect(alert).toHaveTextContent('使用中のカテゴリーです');
    expect(screen.getByText('カテゴリーを編集')).toBeInTheDocument();
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('Error 以外で失敗したら既定の文言を出す', async () => {
    vi.mocked(api.deleteTagCategory).mockRejectedValue('boom');
    await renderPage();
    await userEvent.click(getRowButton('ジャンル'));
    await userEvent.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    await userEvent.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '削除に失敗しました'
    );
  });

  // 前の失敗を持ち越すと、別のカテゴリーを開いた瞬間に関係の無いエラーが見える
  it('失敗の後に閉じて開き直したとき、前のエラーは残らない', async () => {
    vi.mocked(api.deleteTagCategory).mockRejectedValue(new Error('失敗した'));
    await renderPage();
    await userEvent.click(getRowButton('ジャンル'));
    await userEvent.click(within(getEditDialog()).getByRole('button', { name: '削除' }));
    await userEvent.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    await within(getEditDialog()).findByRole('alert');

    await userEvent.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText('カテゴリーを編集')).not.toBeInTheDocument());
    await userEvent.click(getRowButton('ジャンル'));
    expect(within(getEditDialog()).queryByRole('alert')).not.toBeInTheDocument();
  });
});
