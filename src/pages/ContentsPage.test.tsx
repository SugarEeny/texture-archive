import { render, screen, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ContentsPage from './ContentsPage';
import { api } from '../services/api';
import { resetCardVariantStoreForTest } from '../utils/cardVariantStore';
import {
  getContentsView,
  resetContentsViewStoreForTest,
  updateContentsView
} from '../utils/contentsViewStore';
import { resetCustomViewsForTest } from '../utils/customViewsStore';
import {
  getContentsListTotalCount,
  resetContentsListTotalCountForTest
} from '../utils/contentsListTotalCountStore';
import { createMockCustomView } from '../test-utils/mockCustomView';

const mockUseInfiniteContents = vi.fn(
  (_pageSize: number, _searchQuery: string, _options: Record<string, unknown>) => ({
    products: [],
    isLoading: false,
    hasMore: false,
    totalCount: 0,
    loadMore: vi.fn(),
    refetch: vi.fn(),
    cacheKey: 'base-cache-key'
  })
);

// ContentList 自体の描画（サムネ・空表示等）は ContentList.test.tsx が担当する。
// ここでは ContentsPage が viewMode に応じて正しい storageKey / cacheKey / key を
// 組み立てて渡していることだけを、受け取った props をそのまま data 属性へ出すスタブで検証する
// 0 件のときの文言はページが決めて emptyState で渡すので、スタブはそれもそのまま出す
vi.mock('../components/contents/ContentList', () => ({
  default: ({
    storageKey,
    cacheKey,
    emptyState
  }: {
    storageKey?: string;
    cacheKey?: string;
    emptyState?: React.ReactNode;
  }) => (
    <div data-testid='content-list-stub' data-storage-key={storageKey} data-cache-key={cacheKey}>
      {emptyState}
    </div>
  )
}));

vi.mock('../hooks/useInfiniteContents', () => ({
  useInfiniteContents: (pageSize: number, searchQuery: string, options: Record<string, unknown>) =>
    mockUseInfiniteContents(pageSize, searchQuery, options)
}));

const mockClearSelection = vi.fn();
let mockSelectedIds = new Set<string>();
const mockBatchHandlerRef: { current: (() => void | Promise<void>) | null } = { current: null };

vi.mock('../services/api', () => ({
  api: {
    softDeleteContent: vi.fn(),
    softDeleteContents: vi.fn(),
    getCustomViews: vi.fn().mockResolvedValue([]),
    updateCustomViews: vi.fn().mockImplementation((views) => Promise.resolve(views))
  }
}));

vi.mock('../contexts/ContentSelectionContext', () => ({
  useContentSelectionCtx: () => ({
    selectedIds: mockSelectedIds,
    selectionMode: false,
    selectedCount: 0,
    selectionModeRef: { current: false },
    isSelected: vi.fn(() => false),
    handleCardClick: vi.fn(),
    addToSelection: vi.fn(),
    clearSelection: mockClearSelection,
    registerBatchHandlers: (handlers: { delete?: () => void | Promise<void> }) => {
      if (handlers.delete) mockBatchHandlerRef.current = handlers.delete;
    },
    triggerBatch: vi.fn()
  })
}));

vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({ maturityRatings: [] })
}));

let mockIsAdmin = true;
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ isAdmin: mockIsAdmin })
}));

let mockSearchParams = new URLSearchParams();
const mockSetSearchParams = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useSearchParams: () => [mockSearchParams, mockSetSearchParams],
  // ContentList が useNavigationType でスクロール復元の遷移種別を判定するため必要
  useNavigationType: () => 'POP'
}));

describe('ContentsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // カードのバリアント表示位置はモジュールストア（sessionStorage 永続）に載るため初期化する
    resetCardVariantStoreForTest();
    mockSearchParams = new URLSearchParams();
    mockIsAdmin = true;
    mockSelectedIds = new Set();
    mockBatchHandlerRef.current = null;
    mockUseInfiniteContents.mockReturnValue({
      products: [],
      isLoading: false,
      hasMore: false,
      totalCount: 0,
      loadMore: vi.fn(),
      refetch: vi.fn(),
      cacheKey: 'base-cache-key'
    });
    localStorage.clear();
    resetContentsViewStoreForTest();
    resetCustomViewsForTest();
    resetContentsListTotalCountForTest();
    vi.mocked(api.getCustomViews).mockResolvedValue([]);
  });

  describe('カスタムビュー', () => {
    const view = createMockCustomView({
      view: { ...getContentsView(), viewMode: 'tile', thumbnailFit: 'contain' }
    });

    it('?view=<id> を開くと保存済みの表示設定が効く', async () => {
      vi.mocked(api.getCustomViews).mockResolvedValue([view]);
      mockSearchParams = new URLSearchParams('view=view-1&ct=manga');

      render(<ContentsPage />);
      await vi.waitFor(() => expect(getContentsView().viewMode).toBe('tile'));

      expect(getContentsView().thumbnailFit).toBe('contain');
      // 端末の好みは書き換えない（ビューの見た目が素の一覧に残らない）
      expect(localStorage.getItem('ta:contents:view')).toBeNull();
    });

    it('ビューを開いている間の表示設定の変更は端末へ保存されない', async () => {
      vi.mocked(api.getCustomViews).mockResolvedValue([view]);
      mockSearchParams = new URLSearchParams('view=view-1');
      render(<ContentsPage />);
      await vi.waitFor(() => expect(getContentsView().viewMode).toBe('tile'));

      act(() => updateContentsView({ viewMode: 'list' }));

      expect(getContentsView().viewMode).toBe('list');
      expect(localStorage.getItem('ta:contents:view')).toBeNull();
    });

    it('ビューから離れると端末ローカルの表示設定へ戻る', async () => {
      act(() => updateContentsView({ viewMode: 'compact' }));
      vi.mocked(api.getCustomViews).mockResolvedValue([view]);
      mockSearchParams = new URLSearchParams('view=view-1');
      const { unmount } = render(<ContentsPage />);
      await vi.waitFor(() => expect(getContentsView().viewMode).toBe('tile'));

      unmount();

      expect(getContentsView().viewMode).toBe('compact');
    });

    it('存在しないビュー ID は URL から取り除く（素の一覧として振る舞う）', async () => {
      mockSearchParams = new URLSearchParams('view=消えたビュー&ct=manga');

      render(<ContentsPage />);

      await vi.waitFor(() => expect(mockSetSearchParams).toHaveBeenCalled());
      const updater = mockSetSearchParams.mock.calls[0][0] as (
        p: URLSearchParams
      ) => URLSearchParams;
      const next = updater(mockSearchParams);
      expect(next.get('view')).toBeNull();
      expect(next.get('ct')).toBe('manga');
    });
  });

  it('エラーなくレンダーされる', () => {
    expect(() => render(<ContentsPage />)).not.toThrow();
  });

  it('アンマウント時に clearSelection が呼ばれる', () => {
    const { unmount } = render(<ContentsPage />);
    unmount();
    expect(mockClearSelection).toHaveBeenCalled();
  });

  it('バッチ削除成功後に clearSelection が呼ばれ選択モードが解除される', async () => {
    mockSelectedIds = new Set(['1', '2']);
    vi.mocked(api.softDeleteContents).mockResolvedValue(undefined);
    render(<ContentsPage />);
    await act(async () => {
      await mockBatchHandlerRef.current?.();
    });
    expect(api.softDeleteContents).toHaveBeenCalledWith([1, 2]);
    expect(mockClearSelection).toHaveBeenCalled();
  });

  it('URL に ?q=test があると searchQuery を渡して useInfiniteContents を呼ぶ', () => {
    mockSearchParams = new URLSearchParams('q=test');
    render(<ContentsPage />);
    expect(mockUseInfiniteContents).toHaveBeenCalledWith(20, 'test', expect.any(Object));
  });

  it('URL に ?q= がない場合は空文字で useInfiniteContents を呼ぶ', () => {
    render(<ContentsPage />);
    expect(mockUseInfiniteContents).toHaveBeenCalledWith(
      20,
      '',
      expect.objectContaining({ filterState: expect.any(Object) })
    );
  });

  // クリエイター/パブリッシャーの絞り込み導線はバー廃止に伴い /creators/:id・/publishers/:id へ
  // 一本化された。/contents 側は ?publisher=・?creator= を読まない（バナーも表示しない）
  it('URL に ?publisher=10 があっても publisherId を渡さない', () => {
    mockSearchParams = new URLSearchParams('publisher=10');
    render(<ContentsPage />);
    const options = mockUseInfiniteContents.mock.calls.at(-1)?.[2];
    expect(options).not.toHaveProperty('publisherId');
  });

  it('URL に ?creator=20 があっても creatorId を渡さない', () => {
    mockSearchParams = new URLSearchParams('creator=20');
    render(<ContentsPage />);
    const options = mockUseInfiniteContents.mock.calls.at(-1)?.[2];
    expect(options).not.toHaveProperty('creatorId');
  });

  it('URL に ?publisher=10 があってもバナー（contents-banner）は表示されない', () => {
    mockSearchParams = new URLSearchParams('publisher=10');
    render(<ContentsPage />);
    expect(screen.queryByTestId('contents-banner')).not.toBeInTheDocument();
  });

  describe('safe-area 対応', () => {
    it('ContentList ラッパーは py-5 を持ち p-5 を持たない（横方向は safe-area 式）', () => {
      render(<ContentsPage />);
      const wrapper = screen.getByTestId('contents-list-wrapper');
      expect(wrapper).toHaveClass('py-5');
      expect(wrapper).not.toHaveClass('p-5');
    });

    it('ContentList ラッパーに style.paddingLeft / paddingRight が設定される', () => {
      render(<ContentsPage />);
      const wrapper = screen.getByTestId('contents-list-wrapper');
      expect(wrapper.style.paddingLeft).toBeTruthy();
      expect(wrapper.style.paddingRight).toBeTruthy();
    });
  });

  // タイル表示の外周余白は 2026-08 に ContentsPage のラッパーから ContentList のグリッドルート
  // 自身（.ta-view-outer-pad、--ta-view-outer-pad = tile.gapPx。contentsView.test.ts 参照）へ
  // 移した。ここではラッパー側が何も持たなくなったことだけを確認する（実際の余白適用は
  // ContentList.test.tsx が CSS 変数として検証する）
  describe('タイル表示の外周余白', () => {
    it('viewMode=tile では py-5 クラスも style によるパディングも持たない', async () => {
      updateContentsView({ viewMode: 'tile' });
      render(<ContentsPage />);
      await act(async () => {});

      const wrapper = screen.getByTestId('contents-list-wrapper');
      expect(wrapper).toHaveClass('flex-1');
      expect(wrapper).not.toHaveClass('py-5');
      expect(wrapper.style.paddingTop).toBe('');
      expect(wrapper.style.paddingLeft).toBe('');
      expect(wrapper.style.paddingRight).toBe('');
    });

    it('viewMode=card に戻すと固定 1.25rem（py-5 + style によるパディング）に戻る', async () => {
      updateContentsView({ viewMode: 'tile' });
      updateContentsView({ viewMode: 'card' });
      render(<ContentsPage />);
      await act(async () => {});

      const wrapper = screen.getByTestId('contents-list-wrapper');
      expect(wrapper).toHaveClass('py-5');
      expect(wrapper.style.paddingLeft).toBeTruthy();
      expect(wrapper.style.paddingRight).toBeTruthy();
    });
  });

  // 表示形式（viewMode）切替で ContentList が key 変更により再マウントされる際、
  // grid-state（sessionStorage）の混線を防ぐため storageKey にモードを含める。
  // cacheKey はモードに依存させず一定に保つ（contentsListAnchor の橋渡しに使うため）
  describe('表示形式（viewMode）と storageKey', () => {
    it('既定（card）では storageKey が `${cacheKey}:card` になる', async () => {
      render(<ContentsPage />);
      await act(async () => {});
      const stub = screen.getByTestId('content-list-stub');
      expect(stub.dataset.storageKey).toBe('base-cache-key:card');
      expect(stub.dataset.cacheKey).toBe('base-cache-key');
    });

    it('viewMode=list では storageKey が `${cacheKey}:list` になる', async () => {
      updateContentsView({ viewMode: 'list' });
      render(<ContentsPage />);
      await act(async () => {});
      const stub = screen.getByTestId('content-list-stub');
      expect(stub.dataset.storageKey).toBe('base-cache-key:list');
    });

    it('viewMode=compact では storageKey が `${cacheKey}:compact` になる', async () => {
      updateContentsView({ viewMode: 'compact' });
      render(<ContentsPage />);
      await act(async () => {});
      const stub = screen.getByTestId('content-list-stub');
      expect(stub.dataset.storageKey).toBe('base-cache-key:compact');
    });

    it('viewMode が変わっても cacheKey 自体は変わらない（アンカー橋渡し用）', async () => {
      updateContentsView({ viewMode: 'compact' });
      render(<ContentsPage />);
      await act(async () => {});
      const stub = screen.getByTestId('content-list-stub');
      expect(stub.dataset.cacheKey).toBe('base-cache-key');
    });
  });

  // 条件で 0 件になったのに「新しい作品を追加してください」と出すと、作品が無いのかと誤解させる
  describe('0 件のときの文言', () => {
    it('絞り込みがあると「条件に一致する作品がありません」を渡す', async () => {
      mockSearchParams = new URLSearchParams('ct=manga');
      render(<ContentsPage />);
      await act(async () => {});

      expect(screen.getByText('条件に一致する作品がありません')).toBeInTheDocument();
    });

    it('キーワード検索だけでも同じ文言を渡す', async () => {
      mockSearchParams = new URLSearchParams('q=テスト');
      render(<ContentsPage />);
      await act(async () => {});

      expect(screen.getByText('条件に一致する作品がありません')).toBeInTheDocument();
    });

    it('「絞り込みを解除」で検索語と絞り込みだけを消し、並び替えとビューは残す', async () => {
      mockSearchParams = new URLSearchParams('q=テスト&ct=manga&tag=1,2&sort=title&view=view-1');
      render(<ContentsPage />);
      await act(async () => {});

      fireEvent.click(screen.getByRole('button', { name: '絞り込みを解除' }));
      const [update, options] = mockSetSearchParams.mock.calls.at(-1)!;
      expect(update(mockSearchParams).toString()).toBe('sort=title&view=view-1');
      expect(options).toEqual({ replace: true });
    });

    it('条件が無く管理者なら、種類ごとの 3 つの入口を添える', async () => {
      render(<ContentsPage />);
      await act(async () => {});

      expect(screen.getByText('作品がありません')).toBeInTheDocument();
      expect(screen.getByText('種類を選んで追加してください')).toBeInTheDocument();
      expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
        '/contents/add/purchase',
        '/contents/add/subscription',
        '/contents/add/social-media'
      ]);
      expect(screen.getByRole('link', { name: /買い切り/ })).toHaveTextContent(
        'ストアで買った作品'
      );
      expect(screen.queryByText('条件に一致する作品がありません')).not.toBeInTheDocument();
    });

    // 追加ページは管理者専用。押しても入れないボタンを見せない
    it('条件が無く管理者でなければ入口を出さない（ContentList の既定の表示に任せる）', async () => {
      mockIsAdmin = false;
      render(<ContentsPage />);
      await act(async () => {});

      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });
  });

  describe('ヘッダーへ渡す総件数', () => {
    it('取得済みなら totalCount をそのまま流す', async () => {
      mockUseInfiniteContents.mockReturnValue({
        products: [],
        isLoading: false,
        hasMore: false,
        totalCount: 42,
        loadMore: vi.fn(),
        refetch: vi.fn(),
        cacheKey: 'base-cache-key'
      });
      render(<ContentsPage />);
      await act(async () => {});

      expect(getContentsListTotalCount()).toBe(42);
    });

    // 条件を変えた瞬間は totalCount が 0 に戻る。そのまま流すとヘッダーが「0件」と
    // 言い切ってしまうため、ローディング中は件数なし（null）にしてスケルトンと歩調を合わせる
    it('ローディング中（まだ1件も無い）は null にして件数を出さない', async () => {
      mockUseInfiniteContents.mockReturnValue({
        products: [],
        isLoading: true,
        hasMore: false,
        totalCount: 0,
        loadMore: vi.fn(),
        refetch: vi.fn(),
        cacheKey: 'base-cache-key'
      });
      render(<ContentsPage />);
      await act(async () => {});

      expect(getContentsListTotalCount()).toBeNull();
    });
  });
});
