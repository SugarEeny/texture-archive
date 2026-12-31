import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterPlatformsPage } from './MasterPlatformsPage';
import { api } from '../services/api';
import type { PlatformWithUsage, EntityMergePreview } from '../services/api';
import { MasterDataContext } from '../contexts/MasterContext';

vi.mock('../services/api');

const mockPlatforms: PlatformWithUsage[] = [
  {
    id: 1,
    name: 'サンプルストアA',
    type: 'purchase',
    iconPath: 'platforms/1/icon.webp',
    domains: ['example.com'],
    aliases: [],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 3
  },
  {
    id: 2,
    name: 'サンプルサブスクB',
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getPlatforms).mockResolvedValue(mockPlatforms);
  vi.mocked(api.createPlatform).mockResolvedValue({
    id: 3,
    name: 'new',
    type: 'purchase',
    iconPath: null,
    domains: [],
    aliases: [],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 0
  });
  vi.mocked(api.uploadPlatformIcon).mockResolvedValue(undefined);
  vi.mocked(api.updatePlatform).mockResolvedValue({ ...mockPlatforms[0], name: '更新済み' });
  vi.mocked(api.deletePlatform).mockResolvedValue(undefined);
});

async function renderPage() {
  await act(async () => {
    render(<MasterPlatformsPage />);
  });
  await screen.findByText('サンプルストアA');
  return document.body;
}

// Item カードを名前テキストから取得するヘルパー
function getItemByName(name: string) {
  return screen.getByText(name).closest('[role="listitem"]') as HTMLElement;
}

/** 行そのものが 1 つのボタン（押すと編集ダイアログが開く） */
function getRowButton(name: string) {
  return within(getItemByName(name)).getByRole('button');
}

/** 編集ダイアログ（削除確認が重なっていない間はダイアログは 1 つ） */
function getEditDialog() {
  return screen.getByText('プラットフォームを編集').closest('[role="dialog"]') as HTMLElement;
}

function getConfirmDialog() {
  return screen.getByText('削除の確認').closest('[role="dialog"]') as HTMLElement;
}

describe('MasterPlatformsPage', () => {
  it('isLoading=true のときスピナーが表示される', async () => {
    vi.mocked(api.getPlatforms).mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<MasterPlatformsPage />);
    });
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('isLoading=true のとき空メッセージが表示されない', async () => {
    vi.mocked(api.getPlatforms).mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<MasterPlatformsPage />);
    });
    expect(screen.queryByText(/プラットフォームは登録されていません/)).not.toBeInTheDocument();
  });

  // 既定値を配らないので、0 件のときは自分で登録すればよいと分かる必要がある
  it('0 件のとき登録を促すメッセージが表示される', async () => {
    vi.mocked(api.getPlatforms).mockResolvedValue([]);
    await act(async () => {
      render(<MasterPlatformsPage />);
    });
    expect(screen.getByText(/プラットフォームは登録されていません/)).toBeInTheDocument();
  });

  it('データ取得後にスピナーが消えてデータが表示される', async () => {
    await renderPage();
    expect(screen.queryByTestId('loading-spinner')).not.toBeInTheDocument();
    expect(screen.getByText('サンプルストアA')).toBeInTheDocument();
  });

  it('プラットフォーム一覧が表示される', async () => {
    await renderPage();
    expect(screen.getByText('サンプルストアA')).toBeInTheDocument();
    expect(screen.getByText('サンプルサブスクB')).toBeInTheDocument();
  });

  it('検索で一覧がフィルタリングされる', async () => {
    await renderPage();
    const input = screen.getByPlaceholderText('キーワード・ID で絞り込み');
    await userEvent.type(input, 'ストア');
    expect(screen.getByText('サンプルストアA')).toBeInTheDocument();
    expect(screen.queryByText('サンプルサブスクB')).not.toBeInTheDocument();
  });

  it('追加ボタンをクリックするとモーダルが開く', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('プラットフォームを追加')).toBeInTheDocument();
  });

  it('行をクリックすると編集モーダルが開き、その行の ID が出る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルストアA'));
    expect(screen.getByText('プラットフォームを編集')).toBeInTheDocument();
    expect(screen.getByDisplayValue('サンプルストアA')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ID 1 をコピー' })).toBeInTheDocument();
  });

  it('検索欄に ID を入れると、その ID の行だけが残る', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('キーワード・ID で絞り込み'), '2');
    expect(getRowButton('サンプルサブスクB')).toBeInTheDocument();
    expect(screen.queryByText('サンプルストアA')).not.toBeInTheDocument();
  });

  it('一覧の行に「編集」「削除」ボタンは出ない（行が 1 つのボタン）', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(within(getItemByName('サンプルサブスクB')).getAllByRole('button')).toHaveLength(1);
  });

  it('外側コンテナが safe-area フラッシュクラスを持つ', async () => {
    const { container } = await act(async () => render(<MasterPlatformsPage />));
    expect(container.firstElementChild?.className ?? '').toContain('safe-area-inset-left');
  });
});

describe('MasterPlatformsPage のアイコンとドメイン', () => {
  it('iconPath があるカードはアイコン画像を出す', async () => {
    await renderPage();
    const item = getItemByName('サンプルストアA');
    expect(within(item).getByRole('img')).toHaveAttribute(
      'src',
      '/api/media/platforms/1/icon?v=icon.webp'
    );
  });

  it('アイコン画像は ItemMedia（image 型の object-cover）に包まれず object-contain で出る（切り抜かれない）', async () => {
    await renderPage();
    const img = within(getItemByName('サンプルストアA')).getByRole('img');
    expect(img.closest('[data-slot="item-media"]')).toBeNull();
    expect(img).toHaveClass('object-contain');
    // 行（button）の直下に並ぶ共通のアイコン枠（MasterRowIcon）に入る
    const frame = img.closest('[data-testid="master-row-icon"]') as HTMLElement;
    expect(frame).not.toBeNull();
    expect(frame.parentElement).toBe(getRowButton('サンプルストアA'));
  });

  it('頭文字の代替表示も ItemMedia に包まれない', async () => {
    await renderPage();
    const initial = within(getItemByName('サンプルサブスクB')).getByText('サ');
    expect(initial.closest('[data-slot="item-media"]')).toBeNull();
    expect(initial.closest('[data-testid="master-row-icon"]')).not.toBeNull();
  });

  it('iconPath が無いカードは頭文字で代替する', async () => {
    await renderPage();
    const item = getItemByName('サンプルサブスクB');
    expect(within(item).queryByRole('img')).not.toBeInTheDocument();
    expect(within(item).getByText('サ')).toBeInTheDocument();
  });

  it('登録済みドメインを一覧に出す', async () => {
    await renderPage();
    const item = getItemByName('サンプルストアA');
    expect(within(item).getByText(/example\.com/)).toBeInTheDocument();
  });

  it('編集モーダルに既存ドメインのチップが出る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルストアA'));
    expect(screen.getByLabelText('ドメインを追加')).toBeInTheDocument();
    expect(screen.getAllByText('example.com').length).toBeGreaterThan(0);
  });

  it('編集で足したドメインが updatePlatform に渡る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    await userEvent.type(screen.getByLabelText('ドメインを追加'), 'example.net{Enter}');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.updatePlatform).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ domains: ['example.net'] })
    );
  });

  it('編集で別名を消して保存すると updatePlatform に aliases が渡る', async () => {
    vi.mocked(api.getPlatforms).mockResolvedValue([
      { ...mockPlatforms[0], aliases: ['旧ストア'] },
      mockPlatforms[1]
    ]);
    await renderPage();
    await userEvent.click(getRowButton('サンプルストアA'));
    await userEvent.click(screen.getByRole('button', { name: '旧ストア を削除' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.updatePlatform).toHaveBeenCalledWith(1, expect.objectContaining({ aliases: [] }));
  });

  it('編集でサブスクの請求の区切りを月末締めに変えると updatePlatform に渡る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    await userEvent.click(screen.getByLabelText('請求の区切り'));
    await userEvent.click(await screen.findByRole('option', { name: '月末締め' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.updatePlatform).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ billingPeriod: 'monthEnd' })
    );
  });

  it('購入のプラットフォームには請求の区切りの欄が出ず、既存の値(rolling)を送る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルストアA'));
    expect(screen.queryByLabelText('請求の区切り')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /クリア/ }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.updatePlatform).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ billingPeriod: 'rolling' })
    );
  });

  it('サブスクで作成すると選んだ請求の区切りが createPlatform に渡る', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.type(screen.getByPlaceholderText('プラットフォーム名'), '新サブスク');
    await userEvent.click(screen.getByLabelText('タイプ'));
    await userEvent.click(await screen.findByRole('option', { name: 'サブスクリプション' }));
    await userEvent.click(screen.getByLabelText('請求の区切り'));
    await userEvent.click(await screen.findByRole('option', { name: '月末締め' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.createPlatform).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'subscription', billingPeriod: 'monthEnd' })
    );
  });

  it('アイコン付きで作成すると 作成 → アイコン送信 → 再取得 の順になる', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.type(screen.getByPlaceholderText('プラットフォーム名'), '新プラットフォーム');
    const file = new File(['icon'], 'icon.png', { type: 'image/png' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [file] } });
    });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    // 作成の JSON にはアイコンを載せない（バイナリは別エンドポイント）
    expect(api.createPlatform).toHaveBeenCalledWith(
      expect.objectContaining({ name: '新プラットフォーム' })
    );
    expect(api.uploadPlatformIcon).toHaveBeenCalledWith(3, file);
    // アイコンを送った後に取り直さないと一覧が古いアイコンのままになる
    expect(vi.mocked(api.getPlatforms).mock.calls.length).toBeGreaterThan(1);
  });

  it('アイコンを付けない作成ではアイコン送信をしない', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.type(screen.getByPlaceholderText('プラットフォーム名'), '新プラットフォーム');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.uploadPlatformIcon).not.toHaveBeenCalled();
  });

  it('編集でアイコンを差し替えると uploadPlatformIcon が呼ばれる', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    const file = new File(['icon'], 'icon.png', { type: 'image/png' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [file] } });
    });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.uploadPlatformIcon).toHaveBeenCalledWith(2, file);
  });

  it('アイコンのクリアは iconPath: null で送る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルストアA'));
    await userEvent.click(screen.getByRole('button', { name: /クリア/ }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.updatePlatform).toHaveBeenCalledWith(1, expect.objectContaining({ iconPath: null }));
  });

  // PLATFORM_TYPE_LABELS への置き換えで文言が変わっていないことを固定する
  it('種類のバッジ文言が従来どおり表示される', async () => {
    await renderPage();
    expect(screen.getByText('購入')).toBeInTheDocument();
    expect(screen.getByText('サブスクリプション')).toBeInTheDocument();
  });
});

describe('MasterPlatformsPage（ドロワーの絞り込み）', () => {
  it('ドロワーで種類を選ぶと一覧が絞れてチップが出る。× で戻る', async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(screen.getByRole('button', { name: 'サブスクリプション' }));

    expect(screen.getByText('サンプルサブスクB')).toBeInTheDocument();
    expect(screen.queryByText('サンプルストアA')).not.toBeInTheDocument();

    // ヘッダー下のチップはドロワーの外側にあり、開いている間の外側クリックは
    // capture で握り潰される仕様（MasterFilterButton）。先にドロワーを閉じる
    await user.keyboard('{Escape}');
    expect(screen.getByText('種類: サブスクリプション')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '「種類: サブスクリプション」を外す' }));
    expect(screen.getByText('サンプルストアA')).toBeInTheDocument();
  });

  it('件数が "shown / total件" で表示される', async () => {
    const user = userEvent.setup();
    await renderPage();
    expect(screen.getByText('2件')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(screen.getByRole('button', { name: 'サブスクリプション' }));
    expect(screen.getByText('1 / 2件')).toBeInTheDocument();
  });

  it('条件に一致する行が無いとき「条件に一致するデータがありません」を表示し、追加の案内は出ない', async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    // サブスクリプション = サンプルサブスクB のみ一致・アイコンあり = サンプルストアA のみ一致（AND で 0 件になる）
    await user.click(screen.getByRole('button', { name: 'サブスクリプション' }));
    const iconGroup = screen.getByRole('radiogroup', { name: 'アイコン' });
    await user.click(within(iconGroup).getByRole('radio', { name: 'あり' }));

    expect(screen.getByText('条件に一致するデータがありません')).toBeInTheDocument();
    expect(screen.queryByText(/プラットフォームは登録されていません/)).not.toBeInTheDocument();
  });

  it('ドロワーを開いている間だけ一覧を左へ寄せる（一覧の列のクラスは変わらない）', async () => {
    const user = userEvent.setup();
    const { container } = await act(async () => render(<MasterPlatformsPage />));
    await screen.findByText('サンプルストアA');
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

/** 編集ダイアログの「⋯」を開き、メニューの「削除」を押す（削除は直置きでなくメニューの中） */
async function openEditMenu() {
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
  return user;
}

async function clickMenuDelete() {
  const user = await openEditMenu();
  await user.click(await screen.findByRole('menuitem', { name: '削除' }));
}

describe('MasterPlatformsPage（ダイアログ内の削除）', () => {
  it('追加モーダルには削除ボタンが出ない（削除する対象が無い）', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('プラットフォームを追加')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('使用件数 0 のプラットフォームは、編集ダイアログの削除ボタンが有効', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    await openEditMenu();
    const del = await screen.findByRole('menuitem', { name: '削除' });
    expect(del).not.toHaveAttribute('aria-disabled');
  });

  it('使用件数 > 0 のプラットフォームは、削除が disabled で理由の文が出る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルストアA'));
    await openEditMenu();
    const del = await screen.findByRole('menuitem', { name: /削除/ });
    expect(del).toHaveAttribute('aria-disabled', 'true');
    expect(within(del).getByText('3件の作品で使用中のため削除できません')).toBeInTheDocument();
  });

  it('削除 → 確認は編集ダイアログの上に重なり、編集は開いたまま', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    await clickMenuDelete();
    expect(screen.getByText('削除の確認')).toBeInTheDocument();
    expect(within(getConfirmDialog()).getByText(/「サンプルサブスクB」/)).toBeInTheDocument();
    expect(screen.getByText('プラットフォームを編集')).toBeInTheDocument();
    expect(api.deletePlatform).not.toHaveBeenCalled();
  });

  it('確認で「削除する」を押すと deletePlatform が呼ばれ、確認も編集も閉じる', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    await clickMenuDelete();
    await userEvent.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(api.deletePlatform).toHaveBeenCalledWith(2);
    await waitFor(() =>
      expect(screen.queryByText('プラットフォームを編集')).not.toBeInTheDocument()
    );
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('確認で Escape を押すと確認だけ閉じ、編集は開いたまま入力も残る', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    await userEvent.type(screen.getByDisplayValue('サンプルサブスクB'), '2');
    await clickMenuDelete();
    expect(screen.getByText('削除の確認')).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(screen.getByText('プラットフォームを編集')).toBeInTheDocument();
    expect(screen.getByDisplayValue('サンプルサブスクB2')).toBeInTheDocument();
    expect(api.deletePlatform).not.toHaveBeenCalled();
  });

  it('確認で「キャンセル」を押しても編集は開いたまま', async () => {
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    await clickMenuDelete();
    await userEvent.click(within(getConfirmDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByText('削除の確認')).not.toBeInTheDocument());
    expect(screen.getByText('プラットフォームを編集')).toBeInTheDocument();
    expect(api.deletePlatform).not.toHaveBeenCalled();
  });

  it('削除に失敗したら、編集ダイアログの中にエラーを出して開いたままにする', async () => {
    vi.mocked(api.deletePlatform).mockRejectedValue(new Error('使用中のプラットフォームです'));
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    await clickMenuDelete();
    await userEvent.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    const alert = await within(getEditDialog()).findByRole('alert');
    expect(alert).toHaveTextContent('使用中のプラットフォームです');
    expect(screen.getByText('プラットフォームを編集')).toBeInTheDocument();
    expect(screen.queryByText('削除の確認')).not.toBeInTheDocument();
  });

  it('Error 以外で失敗したら既定の文言を出す', async () => {
    vi.mocked(api.deletePlatform).mockRejectedValue('boom');
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    await clickMenuDelete();
    await userEvent.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    expect(await within(getEditDialog()).findByRole('alert')).toHaveTextContent(
      '削除に失敗しました'
    );
  });

  // 前の失敗を持ち越すと、別のプラットフォームを開いた瞬間に関係の無いエラーが見える
  it('失敗の後に閉じて開き直したとき、前のエラーは残らない', async () => {
    vi.mocked(api.deletePlatform).mockRejectedValue(new Error('失敗した'));
    await renderPage();
    await userEvent.click(getRowButton('サンプルサブスクB'));
    await clickMenuDelete();
    await userEvent.click(within(getConfirmDialog()).getByRole('button', { name: '削除する' }));
    await within(getEditDialog()).findByRole('alert');

    await userEvent.click(within(getEditDialog()).getByRole('button', { name: 'キャンセル' }));
    await waitFor(() =>
      expect(screen.queryByText('プラットフォームを編集')).not.toBeInTheDocument()
    );
    await userEvent.click(getRowButton('サンプルサブスクB'));
    expect(within(getEditDialog()).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('MasterPlatformsPage（仮登録）', () => {
  const provisional: PlatformWithUsage = {
    ...mockPlatforms[1],
    id: 5,
    name: '自動作成ストア',
    provisional: true,
    sourceName: '拡張が送った名前'
  };
  const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

  beforeEach(() => {
    vi.mocked(api.getPlatforms).mockResolvedValue([mockPlatforms[0], provisional]);
  });

  async function renderProvisional() {
    await act(async () => {
      render(<MasterPlatformsPage />);
    });
    await screen.findByText('自動作成ストア');
  }

  it('仮登録の行にだけ「仮登録」の印が付く', async () => {
    await renderProvisional();
    expect(within(getItemByName('自動作成ストア')).getByText('仮登録')).toBeInTheDocument();
    expect(within(getItemByName('サンプルストアA')).queryByText('仮登録')).not.toBeInTheDocument();
  });

  it('編集ダイアログに拡張から受けた名前を補足として見せる', async () => {
    await renderProvisional();
    await userEvent.click(getRowButton('自動作成ストア'));
    expect(
      within(getEditDialog()).getByText(/拡張から受けた名前: 拡張が送った名前/)
    ).toBeInTheDocument();
  });

  it('「⋯」→「確認済みにする」で provisional:false を送り、一覧を読み直して編集を閉じる', async () => {
    const user = setupUser();
    await renderProvisional();
    await user.click(getRowButton('自動作成ストア'));
    await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
    const callsBefore = vi.mocked(api.getPlatforms).mock.calls.length;
    await user.click(await screen.findByRole('menuitem', { name: /確認済みにする/ }));
    expect(api.updatePlatform).toHaveBeenCalledWith(5, { provisional: false });
    await waitFor(() =>
      expect(vi.mocked(api.getPlatforms).mock.calls.length).toBeGreaterThan(callsBefore)
    );
    await waitFor(() =>
      expect(screen.queryByText('プラットフォームを編集')).not.toBeInTheDocument()
    );
  });

  it('確認済みの行には「確認済みにする」が出ない', async () => {
    const user = setupUser();
    await renderProvisional();
    await user.click(getRowButton('サンプルストアA'));
    await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
    expect(await screen.findByRole('menuitem', { name: '統合…' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /確認済みにする/ })).not.toBeInTheDocument();
  });

  it('仮登録の行を保存すると provisional:false も一緒に送る', async () => {
    await renderProvisional();
    await userEvent.click(getRowButton('自動作成ストア'));
    await userEvent.type(screen.getByPlaceholderText('プラットフォーム名'), '改');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(api.updatePlatform).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ provisional: false })
    );
  });

  it('確認済みの行の保存には provisional を載せない', async () => {
    await renderProvisional();
    await userEvent.click(getRowButton('サンプルストアA'));
    await userEvent.type(screen.getByPlaceholderText('プラットフォーム名'), '改');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    const body = vi.mocked(api.updatePlatform).mock.calls[0][1];
    expect(body).not.toHaveProperty('provisional');
  });
});

describe('MasterPlatformsPage（統合）', () => {
  const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });
  const masterRefresh = vi.fn().mockResolvedValue(undefined);
  const preview: EntityMergePreview = {
    from: { id: 2, name: 'サンプルサブスクB', distinguishingText: null },
    to: { id: 1, name: 'サンプルストアA', distinguishingText: null },
    finalName: 'サンプルストアA',
    newAliases: ['サンプルサブスクB'],
    counts: { contents: 0, contracts: 0, domains: 0, inboxRows: 0, inboxDropped: 0, aliases: 0 }
  };

  beforeEach(() => {
    masterRefresh.mockClear();
    vi.mocked(api.previewEntityMerge).mockResolvedValue(preview);
    vi.mocked(api.applyEntityMerge).mockResolvedValue(preview);
  });

  async function renderWithMaster() {
    await act(async () => {
      render(
        <MasterDataContext.Provider
          value={{
            contentTypes: [],
            archiveTypes: [],
            archiveTypeAssignments: [],
            maturityRatings: [],
            creatorTypes: [],
            platforms: [],
            creatorsWithId: [],
            isLoaded: true,
            refresh: masterRefresh
          }}
        >
          <MasterPlatformsPage />
        </MasterDataContext.Provider>
      );
    });
    await screen.findByText('サンプルストアA');
  }

  async function openMerge(user: ReturnType<typeof setupUser>, name: string) {
    await user.click(getRowButton(name));
    await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '統合…' }));
  }

  it('仮登録でない行の「⋯」にも「統合…」が出る', async () => {
    const user = setupUser();
    await renderWithMaster();
    await user.click(getRowButton('サンプルストアA'));
    await user.click(within(getEditDialog()).getByRole('button', { name: 'その他の操作' }));
    expect(await screen.findByRole('menuitem', { name: '統合…' })).toBeInTheDocument();
  });

  it('統合を押すとダイアログが開き、候補に種別名が出る', async () => {
    const user = setupUser();
    await renderWithMaster();
    await openMerge(user, 'サンプルサブスクB');
    expect(screen.getByText('プラットフォームを統合')).toBeInTheDocument();
    const group = screen.getByRole('radiogroup', { name: '統合する相手' });
    expect(within(group).getByText(/購入/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText('プラットフォームを編集')).not.toBeInTheDocument()
    );
  });

  it('実行で一覧とマスタを読み直し、ダイアログが閉じる', async () => {
    const user = setupUser();
    await renderWithMaster();
    await openMerge(user, 'サンプルサブスクB');
    await user.click(
      within(screen.getByRole('radiogroup', { name: '統合する相手' })).getByRole('radio', {
        name: /サンプルストアA/
      })
    );
    await user.click(screen.getByRole('button', { name: '件数を確認' }));
    expect(api.previewEntityMerge).toHaveBeenCalledWith('platform', {
      fromId: 2,
      toId: 1,
      keepName: 'to'
    });
    const callsBefore = vi.mocked(api.getPlatforms).mock.calls.length;
    await user.click(screen.getByRole('button', { name: '統合する' }));
    expect(api.applyEntityMerge).toHaveBeenCalledWith('platform', {
      fromId: 2,
      toId: 1,
      keepName: 'to'
    });
    await waitFor(() =>
      expect(vi.mocked(api.getPlatforms).mock.calls.length).toBeGreaterThan(callsBefore)
    );
    expect(masterRefresh).toHaveBeenCalled();
    expect(screen.queryByText('プラットフォームを統合')).not.toBeInTheDocument();
  });

  it('別名が行に出る', async () => {
    vi.mocked(api.getPlatforms).mockResolvedValue([
      { ...mockPlatforms[0], aliases: ['旧ストア'] },
      mockPlatforms[1]
    ]);
    await renderWithMaster();
    expect(within(getItemByName('サンプルストアA')).getByText(/旧ストア/)).toBeInTheDocument();
  });
});
