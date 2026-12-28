import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMockCustomView } from '../test-utils/mockCustomView';
import { resetCustomViewsForTest } from '../utils/customViewsStore';
import { resetContentListsStoreForTest, seedContentListsForTest } from '../utils/contentListsStore';
import { resetPlaylistsStoreForTest, seedPlaylistsForTest } from '../utils/playlistsStore';
import {
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../utils/bookmarkListsStore';
import { resetInboxCountsForTest, seedInboxCountsForTest } from '../utils/inboxCountsStore';
import type { CustomView } from '../types/customView';
import type { ContentListMeta } from '../services/api';

// AuthContext モック（LogoutNavItem が useAuth を呼ぶため）。
// isAdmin は admin 限定セクションの出し分けに使われる
let mockIsAdmin = true;
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ logout: vi.fn(), isAdmin: mockIsAdmin })
}));

// ルーターモック
const mockNavigate = vi.fn();
let mockPathname = '/contents';
let mockSearch = '';
let mockViews: CustomView[] = [];

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: mockPathname, search: mockSearch }),
  useParams: () => ({}),
  // CustomViewsSection が開いているビューの判定に使う
  useSearchParams: () => [new URLSearchParams(mockSearch), vi.fn()]
}));

// API モック
vi.mock('../services/api', () => ({
  api: {
    // マイリスト（useContentLists がマウント時に取得する）
    getContentLists: vi.fn().mockResolvedValue({ lists: [], items: [] }),
    getDashboards: vi.fn().mockResolvedValue([]),
    // プレイリスト（usePlaylists がマウント時に取得する）
    getPlaylists: vi.fn().mockResolvedValue([]),
    // ブックマークリスト（useBookmarkLists がマウント時に取得する）
    getBookmarkLists: vi.fn().mockResolvedValue([]),
    // 取り込みの件数（InboxSection がマウント時に取得する）
    getInboxCounts: vi.fn().mockResolvedValue({ metadata: 0, creators: 0, publishers: 0 }),
    getCustomViews: vi.fn(() => Promise.resolve(mockViews)),
    updateCustomViews: vi.fn().mockImplementation((views) => Promise.resolve(views))
  }
}));

// CurrentContentContext モック
let mockCurrentContent: { id: number; title: string } | null = null;

vi.mock('../contexts/CurrentContentContext', () => ({
  useCurrentContent: () => ({ currentContent: mockCurrentContent })
}));

import Sidebar from './Sidebar';
import { createMockBookmarkList } from '../test-utils/mockBookmarkListDetail';

/** マイリスト 1 件（id=3）。行の下に子アイテムをぶら下げる先として使う */
function seedLists(lists: ContentListMeta[] = [MY_LIST]): void {
  seedContentListsForTest({ lists, items: [] });
}

const MY_LIST: ContentListMeta = {
  id: 3,
  name: '積読',
  icon: 'list-filter',
  isShared: false,
  isSystem: false,
  isOwner: true,
  ownerName: 'me',
  itemCount: 1
};

describe('Sidebar - 階層表示', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockCurrentContent = null;
    mockPathname = '/contents';
    mockSearch = '';
    mockViews = [];
    resetCustomViewsForTest();
    resetContentListsStoreForTest();
    resetPlaylistsStoreForTest();
    resetBookmarkListsStoreForTest();
    resetInboxCountsForTest();
    localStorage.clear();
  });

  describe('アコーディオン', () => {
    it('初期表示では admin 専用の 2 セクションだけが畳まれている', async () => {
      await act(async () => {
        render(<Sidebar />);
      });

      expect(screen.getByRole('button', { name: '作品追加' })).toHaveAttribute(
        'aria-expanded',
        'false'
      );
      expect(screen.getByRole('button', { name: 'マスターデータ管理' })).toHaveAttribute(
        'aria-expanded',
        'false'
      );
      expect(screen.getByRole('button', { name: 'カタログ' })).toHaveAttribute(
        'aria-expanded',
        'true'
      );
    });

    it('ルート行のクリックで開閉が反転する', async () => {
      await act(async () => {
        render(<Sidebar />);
      });

      const root = screen.getByRole('button', { name: 'カタログ' });
      await userEvent.click(root);
      expect(root).toHaveAttribute('aria-expanded', 'false');

      await userEvent.click(root);
      expect(root).toHaveAttribute('aria-expanded', 'true');
    });

    // 畳んだセクションのページへ直接来ても現在地を見失わないこと
    it('畳まれたセクションのページを開いていれば自動で展開する', async () => {
      mockPathname = '/master/tags';
      await act(async () => {
        render(<Sidebar />);
      });

      expect(screen.getByRole('button', { name: 'マスターデータ管理' })).toHaveAttribute(
        'aria-expanded',
        'true'
      );
      // 隣の admin セクションは畳まれたまま
      expect(screen.getByRole('button', { name: '作品追加' })).toHaveAttribute(
        'aria-expanded',
        'false'
      );
    });

    it('現在地のセクションでも畳める', async () => {
      mockPathname = '/master/tags';
      await act(async () => {
        render(<Sidebar />);
      });

      const root = screen.getByRole('button', { name: 'マスターデータ管理' });
      expect(root).toHaveAttribute('aria-expanded', 'true');

      await userEvent.click(root);
      expect(root).toHaveAttribute('aria-expanded', 'false');
    });

    // 畳むと中の現在地が見えなくなるので、ルート行が代わりに現在地を示す
    it('現在地のセクションを畳むとルート行がハイライトされる', async () => {
      mockPathname = '/master/tags';
      await act(async () => {
        render(<Sidebar />);
      });

      const root = screen.getByRole('button', { name: 'マスターデータ管理' });
      expect(root).not.toHaveClass('text-primary');

      await userEvent.click(root);

      expect(root).toHaveClass('text-primary');
      // 現在地を含まないセクションは畳んでも光らない
      expect(screen.getByRole('button', { name: '作品追加' })).not.toHaveClass('text-primary');
    });

    /** 全ルートを畳んだうえで、光っているルートのラベルを集める */
    async function collapsedActiveRoots(): Promise<string[]> {
      const roots = screen.getAllByRole('button', { expanded: true });
      for (const root of roots) await userEvent.click(root);
      return screen
        .getAllByRole('button', { expanded: false })
        .filter((b) => b.className.includes('text-primary'))
        .map((b) => b.textContent ?? '');
    }

    it('素の一覧ではコンテンツだけが光る', async () => {
      mockPathname = '/contents';
      mockSearch = '';
      await act(async () => {
        render(<Sidebar />);
      });

      expect(await collapsedActiveRoots()).toEqual(['作品']);
    });

    // 絞り込みドロワーの「マイリスト」は行から開いたときと同じ `?list=` を書くので、
    // マーカーが無ければ現在地は「すべての作品」側のまま
    it('一覧でリスト絞り込みをかけてもコンテンツだけが光る', async () => {
      mockPathname = '/contents';
      mockSearch = '?list=3';
      await act(async () => {
        render(<Sidebar />);
      });

      expect(await collapsedActiveRoots()).toEqual(['作品']);
    });

    it('マイリストの行から開いたときはマイリストだけが光る', async () => {
      mockPathname = '/contents';
      mockSearch = '?list=3&from=list';
      await act(async () => {
        render(<Sidebar />);
      });

      expect(await collapsedActiveRoots()).toEqual(['マイリスト']);
    });

    it('ルート行はページ遷移しない（トグル専用）', async () => {
      await act(async () => {
        render(<Sidebar />);
      });

      await userEvent.click(screen.getByRole('button', { name: '作品' }));
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  it('/contents では子アイテムを表示しない', async () => {
    mockCurrentContent = { id: 1, title: 'テスト作品' };
    mockPathname = '/contents';
    await act(async () => {
      render(<Sidebar />);
    });
    expect(screen.queryByText('テスト作品')).toBeNull();
  });

  it('/contents/add/purchase では子アイテムを表示しない', async () => {
    mockCurrentContent = { id: 1, title: 'テスト作品' };
    mockPathname = '/contents/add/purchase';
    await act(async () => {
      render(<Sidebar />);
    });
    expect(screen.queryByText('テスト作品')).toBeNull();
  });

  it('/contents/123 + currentContent あり → 子アイテムを表示する', async () => {
    mockCurrentContent = { id: 123, title: 'テスト作品タイトル' };
    mockPathname = '/contents/123';
    render(<Sidebar />);
    expect(await screen.findByText('テスト作品タイトル')).toBeInTheDocument();
  });

  it('/contents/123 で currentContent がない → 子アイテム非表示', async () => {
    mockCurrentContent = null;
    mockPathname = '/contents/123';
    await act(async () => {
      render(<Sidebar />);
    });
    expect(screen.queryByTestId('content-sub-nav')).toBeNull();
  });

  it('子アイテムクリックで /contents/:id へ遷移', async () => {
    mockCurrentContent = { id: 42, title: '作品名' };
    mockPathname = '/contents/42';
    render(<Sidebar />);
    const item = await screen.findByText('作品名');
    await userEvent.click(item);
    expect(mockNavigate).toHaveBeenCalledWith('/contents/42');
  });

  it('/contents/123 で「すべての作品」がアクティブ表示される', async () => {
    mockCurrentContent = { id: 123, title: 'テスト作品' };
    mockPathname = '/contents/123';
    render(<Sidebar />);
    // 子アイテムが表示されたタイミングで親もアクティブ
    await screen.findByText('テスト作品');
    const allContents = screen.getByText('すべての作品');
    expect(allContents.closest('div')).toHaveClass('text-primary');
  });

  // カスタムビューを開いている間は現在地がそちらなので、親まで光ると現在地が2つに見える
  it('カスタムビューを開いている間は「すべての作品」をアクティブにしない', async () => {
    mockViews = [createMockCustomView({ id: 'view-1' })];
    mockPathname = '/contents';
    mockSearch = '?view=view-1&ct=manga';
    await act(async () => {
      render(<Sidebar />);
    });
    const allContents = screen.getByText('すべての作品');
    expect(allContents.closest('div')).not.toHaveClass('text-primary');
    expect(screen.getByTestId('contents-nav-group')).not.toHaveClass('bg-primary-soft');
  });

  // 「どこから開いたか」を保つ: ビュー経由なら現在地の表示はそのビュー行が引き受ける
  it('ビュー経由で開いた作品の項目は、そのビューの下に出す', async () => {
    mockViews = [createMockCustomView({ id: 'view-1', name: '未読の漫画' })];
    mockCurrentContent = { id: 123, title: 'テスト作品' };
    mockPathname = '/contents/123';
    mockSearch = '?view=view-1';
    render(<Sidebar />);

    const subNav = await screen.findByTestId('content-sub-nav');
    expect(subNav.closest('[data-testid="custom-view-group"]')).toHaveTextContent('未読の漫画');
    expect(subNav.closest('[data-testid="contents-nav-group"]')).toBeNull();
    expect(screen.getByText('すべての作品').closest('div')).not.toHaveClass('text-primary');
  });

  it('ビュー経由でなければ従来どおり「すべての作品」の下に出す', async () => {
    mockViews = [createMockCustomView({ id: 'view-1', name: '未読の漫画' })];
    mockCurrentContent = { id: 123, title: 'テスト作品' };
    mockPathname = '/contents/123';
    render(<Sidebar />);

    const subNav = await screen.findByTestId('content-sub-nav');
    expect(subNav.closest('[data-testid="contents-nav-group"]')).not.toBeNull();
    expect(screen.getByText('すべての作品').closest('div')).toHaveClass('text-primary');
  });

  // ビューを消してから詳細を開いたままにした場合。行が無いので子アイテムを見失わないようにする
  it('URL の view が実在しないビューなら「すべての作品」の下へ落とす', async () => {
    mockViews = [];
    mockCurrentContent = { id: 123, title: 'テスト作品' };
    mockPathname = '/contents/123';
    mockSearch = '?view=deleted';
    render(<Sidebar />);

    const subNav = await screen.findByTestId('content-sub-nav');
    await vi.waitFor(() =>
      expect(subNav.closest('[data-testid="contents-nav-group"]')).not.toBeNull()
    );
  });

  // 「どこから開いたか」を保つ: マイリスト経由なら現在地の表示はそのリスト行が引き受ける
  it('マイリスト経由で開いた作品の項目は、そのリストの下に出す', async () => {
    seedLists();
    mockCurrentContent = { id: 123, title: 'テスト作品' };
    mockPathname = '/contents/123';
    mockSearch = '?list=3&from=list';
    render(<Sidebar />);

    const subNav = await screen.findByTestId('content-sub-nav');
    expect(subNav.closest('[data-testid="content-list-group"]')).toHaveTextContent('積読');
    expect(subNav.closest('[data-testid="contents-nav-group"]')).toBeNull();
    expect(screen.getByText('すべての作品').closest('div')).not.toHaveClass('text-primary');
  });

  // 絞り込みドロワーの「マイリスト」は行から開いたときと同じ `?list=` を書く
  it('一覧でリスト絞り込みをかけただけなら「すべての作品」の下に出す', async () => {
    seedLists();
    mockCurrentContent = { id: 123, title: 'テスト作品' };
    mockPathname = '/contents/123';
    mockSearch = '?list=3';
    render(<Sidebar />);

    const subNav = await screen.findByTestId('content-sub-nav');
    expect(subNav.closest('[data-testid="contents-nav-group"]')).not.toBeNull();
    expect(screen.getByText('すべての作品').closest('div')).toHaveClass('text-primary');
  });

  // リストを消してから詳細を開いたままにした場合。行が無いので子アイテムを見失わないようにする
  it('URL の list が実在しないリストなら「すべての作品」の下へ落とす', async () => {
    seedLists([]);
    mockCurrentContent = { id: 123, title: 'テスト作品' };
    mockPathname = '/contents/123';
    mockSearch = '?list=3&from=list';
    render(<Sidebar />);

    const subNav = await screen.findByTestId('content-sub-nav');
    await vi.waitFor(() =>
      expect(subNav.closest('[data-testid="contents-nav-group"]')).not.toBeNull()
    );
  });

  // クリックでマーカーが落ちると、項目が「すべての作品」の下へ飛んでしまう
  it('入口を持つ子アイテムのクリックでは URL のマーカーを保つ', async () => {
    seedLists();
    mockCurrentContent = { id: 123, title: 'テスト作品' };
    mockPathname = '/contents/123';
    mockSearch = '?list=3&from=list';
    render(<Sidebar />);

    await userEvent.click(await screen.findByText('テスト作品'));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/123?list=3&from=list');
  });

  it('isContentSubView が false になっても子アイテムはアニメーション中 DOM に残る', async () => {
    mockCurrentContent = { id: 1, title: 'テスト作品' };
    mockPathname = '/contents/1';
    const { rerender } = render(<Sidebar />);
    await screen.findByText('テスト作品');

    // /contents へ戻る
    mockPathname = '/contents';
    mockCurrentContent = null;
    rerender(<Sidebar />);
    // setTimeout(200ms) が終わる前はまだ DOM に存在
    expect(screen.getByTestId('content-sub-nav')).toBeInTheDocument();
  });

  it('ルート div に pl-[env(safe-area-inset-left)] クラスが付く（背景フルブリード＋左インセット）', async () => {
    const { container } = render(<Sidebar />);
    expect(container.firstChild).toHaveClass('pl-[env(safe-area-inset-left)]');
  });

  it('子アイテムと「すべての作品」が同じ背景コンテナに含まれる', async () => {
    mockCurrentContent = { id: 1, title: 'テスト作品' };
    mockPathname = '/contents/1';
    render(<Sidebar />);
    await screen.findByText('テスト作品');
    const subNav = screen.getByTestId('content-sub-nav');
    const allContents = screen.getByText('すべての作品');
    // 同じ祖先コンテナを共有している
    expect(subNav.closest('[data-testid="contents-nav-group"]')).toBe(
      allContents.closest('[data-testid="contents-nav-group"]')
    );
  });

  // 一般ユーザーは書き込みができないので、操作できない導線は出さない
  // （サーバー側でも writeGuard により 403）
  describe('一般ユーザー', () => {
    beforeEach(() => {
      mockIsAdmin = false;
    });
    afterEach(() => {
      mockIsAdmin = true;
    });

    it('作品追加・マスターデータ管理・ゴミ箱・ユーザー管理を表示しない', () => {
      render(<Sidebar />);
      expect(screen.queryByText('作品追加')).not.toBeInTheDocument();
      expect(screen.queryByText('取り込み')).not.toBeInTheDocument();
      expect(screen.queryByText('マスターデータ管理')).not.toBeInTheDocument();
      expect(screen.queryByText('ゴミ箱')).not.toBeInTheDocument();
      expect(screen.queryByText('ユーザー管理')).not.toBeInTheDocument();
      expect(screen.queryByText('バックアップ')).not.toBeInTheDocument();
      expect(screen.queryByText('一括処理')).not.toBeInTheDocument();
      expect(screen.queryByText('アップロードタスク')).not.toBeInTheDocument();
    });

    it('閲覧系の導線は表示する', () => {
      render(<Sidebar />);
      expect(screen.getByText('すべての作品')).toBeInTheDocument();
      expect(screen.getByText('設定')).toBeInTheDocument();
    });
  });

  it('admin には管理系の導線を表示する', () => {
    render(<Sidebar />);
    expect(screen.getByText('作品追加')).toBeInTheDocument();
    expect(screen.getByText('マスターデータ管理')).toBeInTheDocument();
    expect(screen.getByText('ゴミ箱')).toBeInTheDocument();
    expect(screen.getByText('ユーザー管理')).toBeInTheDocument();
    expect(screen.getByText('バックアップ')).toBeInTheDocument();
    expect(screen.getByText('一括処理')).toBeInTheDocument();
  });

  it('admin には取り込みのルート行が 作品追加 より前に出る', () => {
    render(<Sidebar />);
    const texts = Array.from(document.querySelectorAll('nav *')).map((el) => el.textContent);
    const inbox = texts.findIndex((t) => t === '取り込み');
    expect(inbox).toBeGreaterThanOrEqual(0);
    expect(inbox).toBeLessThan(texts.findIndex((t) => t === '作品追加'));
    expect(screen.getAllByText('作品').length).toBeGreaterThan(0);
    expect(screen.getAllByText('クリエイター').length).toBeGreaterThan(0);
  });

  it('admin では取り込みの子に件数バッジが出る', () => {
    seedInboxCountsForTest({ metadata: 4, creators: 0, publishers: 0 });
    render(<Sidebar />);
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('「一括処理」を押すと /admin/bulk-tasks へ遷移する', async () => {
    render(<Sidebar />);
    await userEvent.click(screen.getByText('一括処理'));
    expect(mockNavigate).toHaveBeenCalledWith('/admin/bulk-tasks');
  });

  it('「アップロードタスク」を押すと /uploads へ遷移する', async () => {
    render(<Sidebar />);
    await userEvent.click(screen.getByText('アップロードタスク'));
    expect(mockNavigate).toHaveBeenCalledWith('/uploads');
  });

  // ラベル無しで続けると「マイリスト」の一部に見える。
  // マイリスト（手で選んだ作品の集合）とカタログ（作品を属性から辿る入口）は別物なので
  // セクションを分けて、その境界が並び順として崩れないことを担保する
  describe('セクションの並び', () => {
    /**
     * nav 内の出現順。
     *
     * 見つからないときに -1 を返すと `-1 < x` が成立してしまい、ラベルが消えても
     * 並び順アサーションが通ってしまう。存在自体をここで担保する
     */
    function orderOf(label: string): number {
      const texts = Array.from(document.querySelectorAll('nav *')).map((el) => el.textContent);
      const index = texts.findIndex((t) => t === label);
      expect(index, `nav 内に「${label}」が見つからない`).toBeGreaterThanOrEqual(0);
      return index;
    }

    it('クリエイター系はカタログセクションとして独立する', async () => {
      await act(async () => {
        render(<Sidebar />);
      });

      expect(screen.getByText('カタログ')).toBeInTheDocument();
      expect(orderOf('マイリスト')).toBeLessThan(orderOf('カタログ'));
      expect(orderOf('カタログ')).toBeLessThan(orderOf('クリエイター'));
      expect(orderOf('クリエイター')).toBeLessThan(orderOf('シリーズ'));
    });

    it('ゴミ箱はコンテンツセクションの末尾に置く（カタログに紛れ込まない）', async () => {
      await act(async () => {
        render(<Sidebar />);
      });

      expect(orderOf('すべての作品')).toBeLessThan(orderOf('ゴミ箱'));
      expect(orderOf('ゴミ箱')).toBeLessThan(orderOf('マイリスト'));
    });
  });

  describe('プレイリスト', () => {
    it('一覧を出し、行のクリックで専用ページへ遷移する', async () => {
      seedPlaylistsForTest([
        {
          id: 4,
          name: '通勤の音',
          icon: 'headphones',
          isShared: false,
          sortOrder: 0,
          isOwner: true,
          ownerName: 'me',
          itemCount: 3,
          createdAt: '2026-08-01T00:00:00.000Z',
          updatedAt: '2026-08-30T00:00:00.000Z'
        }
      ]);
      await act(async () => {
        render(<Sidebar />);
      });
      await userEvent.click(screen.getByText('通勤の音'));
      expect(mockNavigate).toHaveBeenCalledWith('/playlists/4');
    });

    // マイリスト（/contents の絞り込み）とパスが重ならないので matches は排他になる
    it('プレイリストのページではプレイリスト節が現在地になる', async () => {
      mockPathname = '/playlists/4';
      await act(async () => {
        render(<Sidebar />);
      });
      expect(screen.getByText('新しいプレイリスト')).toBeInTheDocument();
    });
  });
  describe('ブックマークリスト', () => {
    const list = createMockBookmarkList({ id: 8, name: '気になる場面', itemCount: 2 });

    // 見つからないときに -1 を返すと並び順の比較が素通りするので、存在も担保する
    function orderOf(label: string): number {
      const texts = Array.from(document.querySelectorAll('nav *')).map((el) => el.textContent);
      const index = texts.findIndex((t) => t === label);
      expect(index, `nav 内に「${label}」が見つからない`).toBeGreaterThanOrEqual(0);
      return index;
    }

    it('プレイリストの直後に独立した節として出て、行のクリックで専用ページへ遷移する', async () => {
      seedBookmarkListsForTest([list]);
      await act(async () => {
        render(<Sidebar />);
      });
      expect(orderOf('プレイリスト')).toBeLessThan(orderOf('ブックマークリスト'));
      expect(orderOf('ブックマークリスト')).toBeLessThan(orderOf('カタログ'));
      await userEvent.click(screen.getByText('気になる場面'));
      expect(mockNavigate).toHaveBeenCalledWith('/bookmark-lists/8');
    });

    it('0件でも節と「新しいブックマークリスト」行が出る（最初の1件を作る導線）', async () => {
      await act(async () => {
        render(<Sidebar />);
      });
      expect(screen.getByText('新しいブックマークリスト')).toBeInTheDocument();
    });
  });
});
