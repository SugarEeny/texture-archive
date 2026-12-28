import { render, screen, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';

vi.mock('../../hooks/useProcessingStatus', () => ({ useProcessingStatus: () => null }));

import ContentList from './ContentList';
import type { Content } from '../../types/ui';
import {
  getCardVariantMemberId,
  setCardVariantMemberId,
  resetCardVariantStoreForTest
} from '../../utils/cardVariantStore';
import { updateContentsView, resetContentsViewStoreForTest } from '../../utils/contentsViewStore';
import {
  setContentsListAnchor,
  getContentsListAnchorIndex,
  resetContentsListAnchorForTest
} from '../../utils/contentsListAnchor';
import type { UseContentSelectionReturn } from '../../hooks/useContentSelection';

// VirtuosoGrid は jsdom で動作しないためモック
// stateChanged を useEffect で即座に呼ぶことで「計測完了後のスナップショット通知」を模倣
const STUB_SNAPSHOT = {
  gap: { column: 0, row: 0 },
  item: { width: 100, height: 100 },
  scrollTop: 1234,
  viewport: { width: 800, height: 600 }
};

// アンカー連携（initialTopMostItemIndex / rangeChanged）はテストから直接検証・発火できるよう捕捉する
const virtuosoCapture = vi.hoisted(() => ({
  initialTopMostItemIndex: undefined as number | undefined,
  restoreStateFrom: undefined as typeof STUB_SNAPSHOT | null | undefined,
  rangeChanged: undefined as ((range: { startIndex: number; endIndex: number }) => void) | undefined
}));

vi.mock('react-virtuoso', () => ({
  VirtuosoGrid: ({
    totalCount,
    itemContent,
    restoreStateFrom,
    stateChanged,
    readyStateChanged,
    initialTopMostItemIndex,
    rangeChanged
  }: {
    totalCount: number;
    itemContent: (index: number) => React.ReactNode;
    restoreStateFrom?: typeof STUB_SNAPSHOT | null;
    stateChanged?: (state: typeof STUB_SNAPSHOT) => void;
    readyStateChanged?: (ready: boolean) => void;
    initialTopMostItemIndex?: number;
    rangeChanged?: (range: { startIndex: number; endIndex: number }) => void;
  }) => {
    virtuosoCapture.initialTopMostItemIndex = initialTopMostItemIndex;
    virtuosoCapture.restoreStateFrom = restoreStateFrom;
    virtuosoCapture.rangeChanged = rangeChanged;

    React.useEffect(() => {
      if (totalCount > 0) {
        stateChanged?.(restoreStateFrom ?? STUB_SNAPSHOT);
        readyStateChanged?.(true);
      }
      // restoreStateFrom は初期化時のみ参照する意図のため依存に含めない
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stateChanged, readyStateChanged, totalCount]);

    return (
      <div data-testid='virtuoso-grid'>
        {Array.from({ length: totalCount }, (_, i) => (
          <div key={i}>{itemContent(i)}</div>
        ))}
      </div>
    );
  }
}));

vi.mock('../../contexts/useMasterData', () => ({
  useMasterData: () => ({ maturityRatings: [] })
}));

// navigationType はテストごとに切り替えるため vi.hoisted の可変ホルダ経由で参照する
const routerMock = vi.hoisted(() => ({
  navigationType: 'POP' as 'POP' | 'PUSH' | 'REPLACE',
  pathname: '/contents'
}));
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: routerMock.pathname, search: '' }),
  useNavigationType: () => routerMock.navigationType
}));

const makeProduct = (id: number): Content =>
  ({
    id,
    title: `コンテンツ${id}`,
    maturity: null,
    thumbnailPath: null,
    tags: [],
    creators: [],
    platforms: []
  }) as unknown as Content;

const mockSelection: UseContentSelectionReturn = {
  selectedIds: new Set(),
  selectionMode: false,
  selectedCount: 0,
  selectionModeRef: { current: false } as React.RefObject<boolean>,
  isSelected: vi.fn(() => false),
  handleCardClick: vi.fn(),
  addToSelection: vi.fn(),
  removeFromSelection: vi.fn(),
  clearSelection: vi.fn()
};

describe('ContentList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    resetCardVariantStoreForTest();
    resetContentsViewStoreForTest();
    resetContentsListAnchorForTest();
    // 既定は POP（作品を開いて戻ってきた想定）。PUSH/REPLACE を検証するテストで上書きする
    routerMock.navigationType = 'POP';
    routerMock.pathname = '/contents';
    // main-scroll-container を DOM に追加（useLayoutEffect で取得される）
    const container = document.createElement('div');
    container.id = 'main-scroll-container';
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.getElementById('main-scroll-container')?.remove();
  });

  it('isLoading=true, products=[] → スケルトンを表示する', () => {
    render(
      <ContentList
        products={[]}
        isLoading={true}
        hasMore={false}
        loadMore={vi.fn()}
        selection={mockSelection}
      />
    );
    expect(screen.getByTestId('content-list-skeleton')).toBeInTheDocument();
  });

  it('isLoading=false, products=[] → "作品がありません" を表示する', () => {
    render(
      <ContentList
        products={[]}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        selection={mockSelection}
      />
    );
    expect(screen.getByText('作品がありません')).toBeInTheDocument();
  });

  // ゴミ箱は「ゴミ箱は空です」を出す。空表示の文言はページごとに違うので差し替えられる必要がある
  it('emptyState を渡すと既定の空表示の代わりにそれを出す', () => {
    render(
      <ContentList
        products={[]}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        selection={mockSelection}
        emptyState={<p>ゴミ箱は空です</p>}
      />
    );
    expect(screen.getByText('ゴミ箱は空です')).toBeInTheDocument();
    expect(screen.queryByText('作品がありません')).not.toBeInTheDocument();
  });

  // ゴミ箱はカードを開く先が無いので、最初の1クリックから選択に倒す必要がある
  // （既定のままだと handleCardClick が false を返して何も起きない）
  it('ゴミ箱では素のクリックでも選択されるよう alwaysToggle を渡す', async () => {
    routerMock.pathname = '/trash';
    const handleCardClick = vi.fn(() => true);
    render(
      <ContentList
        products={[makeProduct(1)]}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        selection={{ ...mockSelection, handleCardClick }}
      />
    );
    await act(async () => {});

    fireEvent.click(screen.getByRole('article'));

    expect(handleCardClick).toHaveBeenCalledWith('1', 0, ['1'], expect.anything(), {
      alwaysToggle: true
    });
  });

  // 作品一覧では素のクリックは「開く」なので選択判定へ回らない（Cmd+click で初めて回る）
  it('作品一覧では alwaysToggle を立てない（クリックは開く操作のまま）', async () => {
    const handleCardClick = vi.fn(() => true);
    render(
      <ContentList
        products={[makeProduct(1)]}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        selection={{ ...mockSelection, handleCardClick }}
      />
    );
    await act(async () => {});

    fireEvent.click(screen.getByRole('article'), { metaKey: true });

    expect(handleCardClick).toHaveBeenCalledWith('1', 0, ['1'], expect.anything(), {
      alwaysToggle: false
    });
  });

  it('products あり → readyStateChanged 後にグリッドが表示されスケルトンが消える', async () => {
    const products = [makeProduct(1), makeProduct(2), makeProduct(3)];
    render(
      <ContentList
        products={products}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        selection={mockSelection}
      />
    );

    // readyStateChanged が呼ばれる前（useLayoutEffect + useEffect 実行後）
    // useEffect(readyStateChanged) は act の後に完了する
    await act(async () => {});

    // グリッドが表示される（visibility: visible）
    const grid = screen.getByTestId('virtuoso-grid');
    expect(grid).toBeVisible();
    // スケルトンは消える
    expect(screen.queryByTestId('content-list-skeleton')).not.toBeInTheDocument();
  });

  it('isLoading=true で products あり → グリッドを表示しつつ下部ローディングを表示する', async () => {
    const products = [makeProduct(1), makeProduct(2)];
    const { rerender } = render(
      <ContentList
        products={products}
        isLoading={false}
        hasMore={true}
        loadMore={vi.fn()}
        selection={mockSelection}
      />
    );

    // readyStateChanged を完了させてグリッドを visible にする
    await act(async () => {});

    // 無限スクロール追加ロード中（isLoading=true に切り替え）
    rerender(
      <ContentList
        products={products}
        isLoading={true}
        hasMore={true}
        loadMore={vi.fn()}
        selection={mockSelection}
      />
    );

    // グリッドは表示されたまま
    expect(screen.getByTestId('virtuoso-grid')).toBeVisible();
    // 下部のローディングが表示される
    expect(screen.getByTestId('loading-more')).toBeInTheDocument();
  });

  it('計測済みのまま products が空になったら、下部ローディングは出さずスケルトンだけにする', async () => {
    const products = [makeProduct(1), makeProduct(2)];
    const { rerender } = render(
      <ContentList
        products={products}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        selection={mockSelection}
      />
    );
    await act(async () => {});

    // 検索条件を変えた直後（products が空 + isLoading=true）
    rerender(
      <ContentList
        products={[]}
        isLoading={true}
        hasMore={false}
        loadMore={vi.fn()}
        selection={mockSelection}
      />
    );

    expect(screen.getByTestId('content-list-skeleton')).toBeInTheDocument();
    // 追加読み込み用の表示がスケルトンに重なって出ない
    expect(screen.queryByTestId('loading-more')).not.toBeInTheDocument();
  });

  // スクロール位置復元・バリアント表示位置破棄の詳細な分岐は useContentListScrollState.test.ts
  // （抽出したフックの単体テスト）が網羅する。ここでは ContentList が実際にそのフックへ
  // 正しく配線されていること（stateChanged/readyStateChanged/scrollContainer 経由）だけを確認する
  describe('スクロール位置復元の配線（詳細分岐は useContentListScrollState.test.ts）', () => {
    it('POP: 保存済み scrollTop とバリアント表示位置の両方を復元する', async () => {
      routerMock.navigationType = 'POP';
      sessionStorage.setItem(
        'grid-state:key-b',
        JSON.stringify({
          gap: { column: 0, row: 0 },
          item: { width: 100, height: 100 },
          scrollTop: 777,
          viewport: { width: 800, height: 600 }
        })
      );
      setCardVariantMemberId(1, 20);
      const products = [makeProduct(1), makeProduct(2)];
      render(
        <ContentList
          products={products}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          storageKey='key-b'
        />
      );

      await act(async () => {});

      expect(document.getElementById('main-scroll-container')?.scrollTop).toBe(777);
      expect(getCardVariantMemberId(1)).toBe(20);
    });

    it('PUSH: 保存済み scrollTop があっても復元せず先頭のまま、バリアント表示位置もクリアする', async () => {
      routerMock.navigationType = 'PUSH';
      sessionStorage.setItem(
        'grid-state:key-push',
        JSON.stringify({
          gap: { column: 0, row: 0 },
          item: { width: 100, height: 100 },
          scrollTop: 777,
          viewport: { width: 800, height: 600 }
        })
      );
      setCardVariantMemberId(1, 20);
      const products = [makeProduct(1), makeProduct(2)];
      render(
        <ContentList
          products={products}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          storageKey='key-push'
        />
      );

      await act(async () => {});

      expect(document.getElementById('main-scroll-container')?.scrollTop).toBe(0);
      expect(getCardVariantMemberId(1)).toBeUndefined();
    });

    it('アンマウント時に storageKey 付きで grid-state を sessionStorage に保存する', async () => {
      const products = [makeProduct(1), makeProduct(2)];
      const { unmount } = render(
        <ContentList
          products={products}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          storageKey='key-a'
        />
      );

      // stateChanged が発火してスナップショットが追跡されるまで待つ
      await act(async () => {});
      unmount();

      const saved = sessionStorage.getItem('grid-state:key-a');
      expect(saved).not.toBeNull();
      expect(JSON.parse(saved as string)).toMatchObject({ scrollTop: 1234 });
    });
  });

  describe('カードサイズ設定', () => {
    const renderList = () =>
      render(
        <ContentList
          products={[makeProduct(1), makeProduct(2)]}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          storageKey='key-grid'
        />
      );

    // グリッドは CSS 変数で駆動する（ティア判定は CSS のメディアクエリ側）
    const gridRoot = () => document.querySelector<HTMLElement>('[data-contents-grid]');

    it('列数モードの設定がティアごとの CSS 変数として DOM に出る', async () => {
      updateContentsView({ mode: 'columns', columns: { sp: 2, tb: 3, pc: 5 } });
      renderList();
      await act(async () => {});

      const el = gridRoot();
      expect(el?.style.getPropertyValue('--ta-cols-sp')).toBe('2');
      expect(el?.style.getPropertyValue('--ta-cols-tb')).toBe('3');
      expect(el?.style.getPropertyValue('--ta-cols-pc')).toBe('5');
    });

    it('設定を変えると CSS 変数が追従する', async () => {
      updateContentsView({ mode: 'columns', columns: { sp: 1, tb: 2, pc: 3 } });
      renderList();
      await act(async () => {});
      expect(gridRoot()?.style.getPropertyValue('--ta-cols-pc')).toBe('3');

      await act(async () => {
        updateContentsView({ columns: { sp: 1, tb: 2, pc: 6 } });
      });
      expect(gridRoot()?.style.getPropertyValue('--ta-cols-pc')).toBe('6');
    });

    it('viewMode=list / compact では列数設定に関わらず全ティア1列・gap 0 になる', async () => {
      updateContentsView({ viewMode: 'list', columns: { sp: 2, tb: 3, pc: 5 } });
      renderList();
      await act(async () => {});

      const el = gridRoot();
      expect(el?.style.getPropertyValue('--ta-cols-sp')).toBe('1');
      expect(el?.style.getPropertyValue('--ta-cols-tb')).toBe('1');
      expect(el?.style.getPropertyValue('--ta-cols-pc')).toBe('1');
      expect(el?.style.getPropertyValue('--ta-view-gap')).toBe('0px');
    });

    it('thumbnailFit が --ta-thumb-fit としてグリッドルートに出る', async () => {
      updateContentsView({ thumbnailFit: 'contain' });
      renderList();
      await act(async () => {});

      expect(gridRoot()?.style.getPropertyValue('--ta-thumb-fit')).toBe('contain');
    });

    it.each([['list' as const], ['compact' as const]])(
      'viewMode=%s でも --ta-thumb-fit は出る',
      async (viewMode) => {
        updateContentsView({ viewMode, thumbnailFit: 'contain' });
        renderList();
        await act(async () => {});

        expect(gridRoot()?.style.getPropertyValue('--ta-thumb-fit')).toBe('contain');
      }
    );

    // 設定変更でカードの再レンダー要因を作らないための設計不変条件。
    // itemContent の deps に thumbnailFit を含めないことで、値が変わっても img の className
    // は不変のまま、グリッドルートの CSS 変数だけが変わることを保証する（ContentList.tsx コメント参照）
    it('thumbnailFit を変えても img の className は不変で、変わるのはグリッドルートの CSS 変数だけ', async () => {
      updateContentsView({ thumbnailFit: 'cover' });
      const products = [{ ...makeProduct(1), thumbnailUrl: '/a.jpg' } as Content];
      render(
        <ContentList
          products={products}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
        />
      );
      await act(async () => {});
      const classNameBefore = document.querySelector('img')?.className;
      expect(classNameBefore).toBeTruthy();

      await act(async () => {
        updateContentsView({ thumbnailFit: 'contain' });
      });

      expect(document.querySelector('img')?.className).toBe(classNameBefore);
      expect(gridRoot()?.style.getPropertyValue('--ta-thumb-fit')).toBe('contain');
    });
  });

  describe('タイル表示のサイズ設定（カードの列数とは独立）', () => {
    const renderList = () =>
      render(
        <ContentList
          products={[makeProduct(1), makeProduct(2)]}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          storageKey='key-tile'
        />
      );
    const gridRoot = () => document.querySelector<HTMLElement>('[data-contents-grid]');

    it('tile.columns / tile.gapPx / tile.radius が CSS 変数として DOM に出る', async () => {
      updateContentsView({
        viewMode: 'tile',
        // カードの列数（1/2/3）とは異なる値にして、tile 側が使われることを確認する
        columns: { sp: 1, tb: 2, pc: 3 },
        tile: {
          mode: 'columns',
          columns: { sp: 4, tb: 5, pc: 8 },
          width: { basis: 'min', px: 160 },
          gapPx: 20,
          radius: 'lg',
          showTitle: true,
          showBadge: true
        }
      });
      renderList();
      await act(async () => {});

      const el = gridRoot();
      expect(el?.style.getPropertyValue('--ta-cols-sp')).toBe('4');
      expect(el?.style.getPropertyValue('--ta-cols-tb')).toBe('5');
      expect(el?.style.getPropertyValue('--ta-cols-pc')).toBe('8');
      expect(el?.style.getPropertyValue('--ta-view-gap')).toBe('20px');
      expect(el?.style.getPropertyValue('--ta-tile-radius')).toBe('16px');
    });

    it('タイルの列数を変えてもカード表示へ戻すとカードの列数のまま（設定が分離している）', async () => {
      updateContentsView({
        viewMode: 'card',
        columns: { sp: 1, tb: 2, pc: 3 },
        tile: {
          mode: 'columns',
          columns: { sp: 4, tb: 5, pc: 8 },
          width: { basis: 'min', px: 160 },
          gapPx: 20,
          radius: 'lg',
          showTitle: true,
          showBadge: true
        }
      });
      renderList();
      await act(async () => {});

      expect(gridRoot()?.style.getPropertyValue('--ta-cols-pc')).toBe('3');
    });
  });

  describe('表示形式ごとのコンポーネント出し分け', () => {
    const renderWithViewMode = () =>
      render(
        <ContentList
          products={[makeProduct(1)]}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
        />
      );

    it('viewMode=card（既定）は ContentCard のサムネを描画する', async () => {
      renderWithViewMode();
      await act(async () => {});
      expect(screen.getByTestId('card-thumbnail')).toBeInTheDocument();
      expect(screen.queryByTestId('row-thumbnail')).not.toBeInTheDocument();
    });

    it('viewMode=list は ContentRow（112x112 正方形サムネ）を描画する', async () => {
      updateContentsView({ viewMode: 'list' });
      renderWithViewMode();
      await act(async () => {});
      expect(screen.queryByTestId('card-thumbnail')).not.toBeInTheDocument();
      expect(screen.getByTestId('row-thumbnail').className).toContain('size-28');
    });

    it('viewMode=compact は ContentRowCompact（32x32 正方形サムネ）を描画する', async () => {
      updateContentsView({ viewMode: 'compact' });
      renderWithViewMode();
      await act(async () => {});
      expect(screen.queryByTestId('card-thumbnail')).not.toBeInTheDocument();
      expect(screen.getByTestId('row-thumbnail').className).toContain('size-8');
    });

    it('viewMode=tile は ContentTile（1:1 + ta-tile-radius）を描画する', async () => {
      updateContentsView({ viewMode: 'tile' });
      renderWithViewMode();
      await act(async () => {});
      expect(screen.queryByTestId('card-thumbnail')).not.toBeInTheDocument();
      const thumb = screen.getByTestId('row-thumbnail');
      expect(thumb.className).toContain('aspect-square');
      expect(thumb.className).toContain('ta-tile-radius');
    });

    it('layout=gallery はストアが list でもギャラリーセル（カード）を描画する', async () => {
      updateContentsView({ viewMode: 'list' });
      render(
        <ContentList
          products={[makeProduct(1)]}
          selection={mockSelection}
          layout='gallery'
          cacheKey='k'
        />
      );
      await act(async () => {});
      // ギャラリーセルはカード（article.rounded-xl）+ rounded-lg のサムネ
      expect(screen.getByTestId('row-thumbnail').className).toContain('rounded-lg');
      expect(screen.getByTestId('row-thumbnail').closest('article')).toHaveClass('bg-card');
      expect(screen.queryByTestId('card-thumbnail')).not.toBeInTheDocument();
    });

    it.each(['list', 'tile'] as const)(
      'layout=card はストアが %s でも ContentCard を描画し、列数は card 基準になる',
      async (viewMode) => {
        updateContentsView({ viewMode, columns: { sp: 2, tb: 3, pc: 5 } });
        render(<ContentList products={[makeProduct(1)]} selection={mockSelection} layout='card' />);
        await act(async () => {});
        expect(screen.getByTestId('card-thumbnail')).toBeInTheDocument();
        const el = document.querySelector<HTMLElement>('[data-contents-grid]');
        expect(el?.style.getPropertyValue('--ta-cols-pc')).not.toBe('1');
      }
    );

    it('viewMode=tile は tile.showTitle/showBadge の設定を ContentTile に渡す', async () => {
      updateContentsView({
        viewMode: 'tile',
        tile: {
          mode: 'columns',
          columns: { sp: 3, tb: 4, pc: 6 },
          width: { basis: 'min', px: 160 },
          gapPx: 8,
          radius: 'md',
          showTitle: false,
          showBadge: false
        }
      });
      // サムネイルあり: showTitle=false でサムネ無しプレースホルダーの caption 経由の表示に
      // フォールバックしないことを確認する（フォールバック自体は ContentTile.test.tsx が担当）
      const products = [
        {
          ...makeProduct(1),
          title: 'タイル用タイトル',
          maturity: 'r18',
          thumbnailUrl: '/a.jpg'
        } as Content
      ];
      render(
        <ContentList
          products={products}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
        />
      );
      await act(async () => {});
      expect(screen.queryByText('タイル用タイトル')).not.toBeInTheDocument();
    });
  });

  // 表示形式を切り替えると ContentsPage 側で key={viewMode} により ContentList ごと
  // 再マウントされる。その瞬間も「見ていた作品」の位置を保つためのアンカー連携
  describe('表示形式切替時の位置保持（contentsListAnchor 連携）', () => {
    it('cacheKey が渡され POP 復元が無ければ、前回のアンカー index を初期表示位置として渡す', async () => {
      setContentsListAnchor('cache-a', 150);

      render(
        <ContentList
          products={[makeProduct(1), makeProduct(2)]}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          cacheKey='cache-a'
        />
      );
      await act(async () => {});

      expect(virtuosoCapture.initialTopMostItemIndex).toBe(150);
    });

    it('別の cacheKey ではアンカーを使わない（前回の検索条件を持ち込まない、先頭の 0 になる）', async () => {
      setContentsListAnchor('cache-a', 150);

      render(
        <ContentList
          products={[makeProduct(1), makeProduct(2)]}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          cacheKey='cache-b'
        />
      );
      await act(async () => {});

      expect(virtuosoCapture.initialTopMostItemIndex).toBe(0);
    });

    it('allowPopRestore=true（既定）で POP 復元がある場合はアンカーより優先し、initialTopMostItemIndex は 0（先頭）にする', async () => {
      routerMock.navigationType = 'POP';
      sessionStorage.setItem('grid-state:key-pop', JSON.stringify(STUB_SNAPSHOT));
      setContentsListAnchor('cache-a', 150);

      render(
        <ContentList
          products={[makeProduct(1), makeProduct(2)]}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          storageKey='key-pop'
          cacheKey='cache-a'
        />
      );
      await act(async () => {});

      expect(virtuosoCapture.initialTopMostItemIndex).toBe(0);
    });

    // storageKey は viewMode ごとに独立（grid-state:<cacheKey>:<mode>）なため、POP 復元は
    // 「そのモードを最後に離れた時点」の古い値になり得る。ContentsPage は viewMode 切替による
    // 再マウントで allowPopRestore=false を渡し、常にアンカーを優先させる（実バグの回帰ガード）
    it('allowPopRestore=false なら POP 復元があってもアンカーを優先する（表示形式切替時の再マウント）', async () => {
      routerMock.navigationType = 'POP';
      sessionStorage.setItem('grid-state:key-pop2', JSON.stringify(STUB_SNAPSHOT));
      setContentsListAnchor('cache-b', 150);

      render(
        <ContentList
          products={[makeProduct(1), makeProduct(2)]}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          storageKey='key-pop2'
          cacheKey='cache-b'
          allowPopRestore={false}
        />
      );
      await act(async () => {});

      expect(virtuosoCapture.initialTopMostItemIndex).toBe(150);
      expect(virtuosoCapture.restoreStateFrom).toBeNull();
    });

    it('allowPopRestore=false なら readyStateChanged で scrollTop も直接適用しない', async () => {
      routerMock.navigationType = 'POP';
      sessionStorage.setItem('grid-state:key-pop3', JSON.stringify(STUB_SNAPSHOT));
      const container = document.getElementById('main-scroll-container') as HTMLElement;
      container.scrollTop = 0;

      render(
        <ContentList
          products={[makeProduct(1), makeProduct(2)]}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          storageKey='key-pop3'
          cacheKey='cache-c'
          allowPopRestore={false}
        />
      );
      await act(async () => {});

      // STUB_SNAPSHOT.scrollTop=1234 が直接適用されていないこと
      expect(container.scrollTop).toBe(0);
    });

    it('rangeChanged が発火するとアンカーへ現在の startIndex を書き込む', async () => {
      render(
        <ContentList
          products={[makeProduct(1), makeProduct(2)]}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
          cacheKey='cache-scroll'
        />
      );
      await act(async () => {});

      act(() => virtuosoCapture.rangeChanged?.({ startIndex: 42, endIndex: 50 }));

      expect(getContentsListAnchorIndex('cache-scroll')).toBe(42);
    });

    it('cacheKey が無ければアンカーへ書き込まない', async () => {
      render(
        <ContentList
          products={[makeProduct(1), makeProduct(2)]}
          isLoading={false}
          hasMore={false}
          loadMore={vi.fn()}
          selection={mockSelection}
        />
      );
      await act(async () => {});

      act(() => virtuosoCapture.rangeChanged?.({ startIndex: 42, endIndex: 50 }));

      expect(getContentsListAnchorIndex('cache-scroll')).toBeNull();
    });
  });
});
