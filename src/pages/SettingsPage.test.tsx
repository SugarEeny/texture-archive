import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import SettingsPage from './SettingsPage';
import { useAuth } from '../contexts/AuthContext';

// パネルは各自テスト済みなので、ページのナビと URL の配線に集中するため軽量スタブに差し替える
vi.mock('../components/settings/DisplaySettingsPanel', () => ({
  DisplaySettingsPanel: () => <div>DISPLAY_PANEL</div>
}));
vi.mock('../components/settings/ViewerSettingsPanel', () => ({
  ViewerSettingsPanel: () => <div>VIEWER_PANEL</div>
}));
vi.mock('../components/settings/CompletionListsPanel', () => ({
  CompletionListsPanel: () => <div>COMPLETION_LISTS_PANEL</div>
}));
vi.mock('../components/settings/UploadSettingsPanel', () => ({
  UploadSettingsPanel: () => <div>UPLOAD_PANEL</div>
}));
vi.mock('../contexts/AuthContext');

const setRole = (role: 'admin' | 'user') => {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 'u1', username: 'x', role },
    isAdmin: role === 'admin',
    loading: false,
    needsSetup: false,
    login: vi.fn(),
    logout: vi.fn(),
    completeSetup: vi.fn()
  });
};

beforeEach(() => setRole('admin'));

function renderPage(url = '/settings') {
  const router = createMemoryRouter(
    [
      { path: '/', element: <div>HOME</div> },
      { path: '/settings', element: <SettingsPage /> }
    ],
    { initialEntries: ['/', url] }
  );
  return { router, ...render(<RouterProvider router={router} />) };
}
const button = (name: string) => screen.getByRole('button', { name });
/** スマホで隠れている側か（幅の判定は CSS なので、クラスで見る） */
const hiddenOnPhone = (el: HTMLElement) => el.closest('.max-md\\:hidden') !== null;

describe('SettingsPage', () => {
  it('6 つのカテゴリを出し、最初は「表示」を開いておく', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: '設定', level: 1 })).toBeInTheDocument();
    const nav = within(screen.getByRole('navigation', { name: '設定の項目' }));
    const roots = nav
      .getAllByRole('button')
      .filter((b) => b.hasAttribute('aria-expanded') || b.textContent === 'このアプリについて');
    expect(roots.map((b) => b.textContent)).toEqual([
      '表示',
      '見る・聴く',
      '追加と取り込み',
      '記録と統計',
      'アカウント',
      'このアプリについて'
    ]);
    expect(button('表示')).toHaveAttribute('aria-expanded', 'true');
    expect(button('見る・聴く')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('DISPLAY_PANEL')).toBeInTheDocument();
  });

  it('見出しを押しても中身は変わらず、開閉だけする', async () => {
    renderPage();
    await userEvent.click(button('見る・聴く'));
    expect(button('見る・聴く')).toHaveAttribute('aria-expanded', 'true');
    // ほかの見出しは勝手に閉じない
    expect(button('表示')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('DISPLAY_PANEL')).toBeInTheDocument();
  });

  it('項目を押すとその画面が開き、場所が URL に入る', async () => {
    const { router } = renderPage();
    await userEvent.click(button('見る・聴く'));
    await userEvent.click(button('画像'));
    expect(screen.getByText('VIEWER_PANEL')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '画像', level: 2 })).toBeInTheDocument();
    expect(screen.queryByText('DISPLAY_PANEL')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?section=image');
  });

  it('URL の場所を直接開ける。その見出しは開いておく', () => {
    renderPage('/settings?section=completion-lists');
    expect(screen.getByText('COMPLETION_LISTS_PANEL')).toBeInTheDocument();
    expect(button('見る・聴く')).toHaveAttribute('aria-expanded', 'true');
  });

  it('スマホでは一覧だけを出し、項目を開くと中身だけになる。「設定」で一覧へ戻る', async () => {
    renderPage();
    expect(hiddenOnPhone(button('表示'))).toBe(false);
    expect(hiddenOnPhone(screen.getByText('DISPLAY_PANEL'))).toBe(true);
    await userEvent.click(button('ホーム'));
    expect(hiddenOnPhone(button('表示'))).toBe(true);
    expect(hiddenOnPhone(screen.getByText('DISPLAY_PANEL'))).toBe(false);
    await userEvent.click(button('設定'));
    expect(hiddenOnPhone(button('表示'))).toBe(false);
  });

  it('スマホで開いた項目は、ブラウザの戻るで一覧へ戻る', async () => {
    const { router } = renderPage();
    await userEvent.click(button('ホーム'));
    await act(async () => router.navigate(-1));
    expect(hiddenOnPhone(button('表示'))).toBe(false);
  });

  describe('検索', () => {
    const box = () => screen.getByRole('textbox', { name: '設定を検索' });

    it('探している間は一覧の代わりに結果を出し、やめると見出しの開閉が元のまま戻る', async () => {
      renderPage();
      await userEvent.click(button('アカウント'));
      await userEvent.type(box(), 'アップロード');
      expect(screen.getByRole('status')).toHaveTextContent(/^\d+ 件$/);
      expect(screen.getByRole('button', { name: /^アップロード方式/ })).toHaveTextContent(
        '追加と取り込み›送り方'
      );
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();

      await userEvent.click(button('検索をクリア'));
      expect(box()).toHaveFocus();
      expect(button('アカウント')).toHaveAttribute('aria-expanded', 'true');
      expect(button('見る・聴く')).toHaveAttribute('aria-expanded', 'false');
    });

    it('検索欄は自動入力の対象から外す', () => {
      renderPage();
      expect(box()).toHaveAttribute('autocomplete', 'off');
    });

    it('結果を押すとその場所が開く。検索の言葉は残す', async () => {
      const { router } = renderPage();
      await userEvent.type(box(), 'PSD');
      await userEvent.click(screen.getByRole('button', { name: /^PSD ファイルを常に表示する/ }));
      expect(screen.getByText('VIEWER_PANEL')).toBeInTheDocument();
      expect(router.state.location.search).toBe('?section=image');
      expect(box()).toHaveValue('PSD');
    });

    it('無ければその旨を伝え、クリアできる', async () => {
      renderPage();
      await userEvent.type(box(), '通知');
      expect(screen.getByText('「通知」に一致する設定はありません')).toBeInTheDocument();
      await userEvent.click(screen.getAllByRole('button', { name: '検索をクリア' })[1]);
      expect(screen.getByRole('navigation')).toBeInTheDocument();
    });

    it('一般ユーザーには管理者用の設定を結果に出さない', async () => {
      setRole('user');
      renderPage();
      await userEvent.type(box(), '1ファイルの上限');
      expect(screen.getByText(/一致する設定はありません/)).toBeInTheDocument();
    });

    it('スマホの項目の画面から、検索ボタンで検索欄へ移れる', async () => {
      renderPage('/settings?section=image');
      expect(hiddenOnPhone(box())).toBe(true);
      await userEvent.click(button('設定を検索'));
      expect(hiddenOnPhone(box())).toBe(false);
      expect(box()).toHaveFocus();
    });
  });

  // サーバー全体の設定は admin にだけ見せる（変更はサーバー側でも requireAdmin で拒否）
  it('一般ユーザーには管理者用の項目を出さず、項目が 1 つになったカテゴリは直接開く', async () => {
    setRole('user');
    renderPage();
    expect(screen.queryByRole('button', { name: '読了リスト' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '受け付ける上限と履歴' })).not.toBeInTheDocument();
    // 動画は端末に保存する項目があるので全員に出す
    expect(screen.getByText('動画')).toBeInTheDocument();
    // ソースの提供とライセンス表示なので、全員が読めなければならない
    expect(button('このアプリについて')).toBeInTheDocument();
    expect(button('追加と取り込み')).not.toHaveAttribute('aria-expanded');
    await userEvent.click(button('追加と取り込み'));
    expect(screen.getByText('UPLOAD_PANEL')).toBeInTheDocument();
  });

  it('一般ユーザーが管理者用の場所の URL を開いたら、先頭の画面を出す', () => {
    setRole('user');
    renderPage('/settings?section=completion-lists');
    expect(screen.queryByText('COMPLETION_LISTS_PANEL')).not.toBeInTheDocument();
    expect(screen.getByText('DISPLAY_PANEL')).toBeInTheDocument();
  });

  it('外側コンテナが safe-area フラッシュクラスを持つ', () => {
    const { container } = renderPage();
    expect(container.firstElementChild?.className ?? '').toContain('safe-area-inset-left');
  });
});
