import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { GridStateSnapshot, ListRange } from 'react-virtuoso';
import { PeopleCollection } from './PeopleCollection';
import type { PeopleCardPerson } from './PeopleCard';

vi.mock('../../contexts/useMasterData', () => ({
  useMasterData: () => ({ maturityRatings: [{ id: 'r18', name: 'R18' }] })
}));

const STUB_SNAPSHOT: GridStateSnapshot = {
  gap: { column: 0, row: 0 },
  item: { width: 100, height: 100 },
  scrollTop: 1234,
  viewport: { width: 800, height: 600 }
};

// VirtuosoGrid は jsdom で動作しないためモック（ContentList.test.tsx と同じ方針）。
// totalCount 件をそのまま itemContent で展開し、渡された List/Item をそのまま使う。
// readyStateChanged / stateChanged はマウント後の useEffect で発火させ、
// isGridReady ゲートの解除とスナップショット通知を模倣する。
// 位置復元まわりの props はテストから検証・発火できるよう捕捉する
const virtuosoCapture = vi.hoisted(() => ({
  restoreStateFrom: undefined as GridStateSnapshot | null | undefined,
  initialTopMostItemIndex: undefined as number | undefined,
  rangeChanged: undefined as ((range: ListRange) => void) | undefined,
  scroller: null as HTMLElement | null,
  /** readyStateChanged(true) を返した直後のスクロール位置（この時点で書かれていないことの検証用） */
  scrollTopAtReady: undefined as number | undefined,
  scrollToIndex: vi.fn()
}));

vi.mock('react-virtuoso', () => ({
  VirtuosoGrid: ({
    totalCount,
    itemContent,
    components,
    readyStateChanged,
    restoreStateFrom,
    stateChanged,
    initialTopMostItemIndex,
    rangeChanged,
    scrollerRef,
    ref
  }: {
    totalCount: number;
    itemContent: (index: number) => React.ReactNode;
    components?: {
      List?: React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;
      Item?: React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;
      Footer?: React.ComponentType;
    };
    readyStateChanged?: (ready: boolean) => void;
    restoreStateFrom?: GridStateSnapshot | null;
    stateChanged?: (state: GridStateSnapshot) => void;
    initialTopMostItemIndex?: number;
    rangeChanged?: (range: ListRange) => void;
    scrollerRef?: (el: HTMLElement | null) => void;
    ref?: Ref<{ scrollToIndex: (index: number) => void }>;
  }) => {
    // restoreStateFrom / initialTopMostItemIndex は Virtuoso が初期化時のみ参照する prop のため、
    // マウント時の値だけを捕捉する（実装側は復元後に null へ戻すので毎レンダー捕捉では検証できない）
    const isFirstRender = useRef(true);
    if (isFirstRender.current) {
      isFirstRender.current = false;
      virtuosoCapture.restoreStateFrom = restoreStateFrom;
      virtuosoCapture.initialTopMostItemIndex = initialTopMostItemIndex;
    }
    virtuosoCapture.rangeChanged = rangeChanged;
    useImperativeHandle(ref, () => ({ scrollToIndex: virtuosoCapture.scrollToIndex }));
    // Virtuoso 本体と同じく、スクロール要素を scrollerRef で渡す。
    // jsdom はレイアウトを持たず scrollTop の代入が効かないため書き込める形に差し替える
    const attachScroller = useCallback(
      (el: HTMLDivElement | null) => {
        if (el) Object.defineProperty(el, 'scrollTop', { value: 0, writable: true });
        virtuosoCapture.scroller = el;
        scrollerRef?.(el);
      },
      [scrollerRef]
    );
    const List = components?.List ?? 'div';
    const Item = components?.Item ?? 'div';
    // 本体と同じく Footer は List の後ろ（項目の末尾）に描画する
    const Footer = components?.Footer;
    useEffect(() => {
      if (totalCount > 0) {
        stateChanged?.(STUB_SNAPSHOT);
        readyStateChanged?.(true);
        // readyStateChanged は本体側でインライン関数のため毎レンダー同一性が変わり、この effect も
        // 都度再実行される。検証したいのは「最初の計測完了時点」なので初回だけ記録する
        if (virtuosoCapture.scrollTopAtReady === undefined) {
          virtuosoCapture.scrollTopAtReady = virtuosoCapture.scroller?.scrollTop;
        }
      }
    }, [totalCount, readyStateChanged, stateChanged]);
    return (
      <div ref={attachScroller}>
        <List>
          {Array.from({ length: totalCount }, (_, i) => (
            <Item key={i}>{itemContent(i)}</Item>
          ))}
        </List>
        {Footer && <Footer />}
      </div>
    );
  }
}));

const narrowModeState = vi.hoisted(() => ({ isNarrow: false }));
vi.mock('../../hooks/usePeopleListNarrowMode', () => ({
  usePeopleListNarrowMode: () => ({ containerRef: vi.fn(), isNarrow: narrowModeState.isNarrow })
}));

// PeopleCollection 自身が useNavigate()（サムネの遷移先を決める）と
// useNavigationType（位置復元）を使うため Router 配下で描画する
function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

const people: PeopleCardPerson[] = [
  {
    id: 1,
    name: 'ゆうき',
    distinguishingText: null,
    iconPath: null,
    contentCount: 32,
    thumbnails: []
  },
  {
    id: 2,
    name: 'さとう',
    distinguishingText: '声優',
    iconPath: null,
    contentCount: 5,
    thumbnails: []
  }
];

beforeEach(() => {
  narrowModeState.isNarrow = false;
  sessionStorage.clear();
  virtuosoCapture.scrollToIndex.mockClear();
  virtuosoCapture.restoreStateFrom = undefined;
  virtuosoCapture.initialTopMostItemIndex = undefined;
  virtuosoCapture.scrollTopAtReady = undefined;
});

describe('PeopleCollection', () => {
  it('isLoading=true のときスピナーを表示する', () => {
    renderWithRouter(
      <PeopleCollection kind='creator' people={[]} isLoading search='' onPersonClick={vi.fn()} />
    );
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('people が空のとき空メッセージを表示する（検索語なし）', () => {
    renderWithRouter(
      <PeopleCollection
        kind='creator'
        people={[]}
        isLoading={false}
        search=''
        onPersonClick={vi.fn()}
      />
    );
    expect(screen.getByText('データがありません')).toBeInTheDocument();
  });

  it('people が空かつ検索語ありのとき検索語を含むメッセージを表示する', () => {
    renderWithRouter(
      <PeopleCollection
        kind='creator'
        people={[]}
        isLoading={false}
        search='ゆうき'
        onPersonClick={vi.fn()}
      />
    );
    expect(screen.getByText('「ゆうき」に一致するデータがありません')).toBeInTheDocument();
  });

  it('ギャラリーカードとして表示する（空きサムネ枠が出る）', () => {
    renderWithRouter(
      <PeopleCollection
        kind='creator'
        people={people}
        isLoading={false}
        search=''
        onPersonClick={vi.fn()}
      />
    );
    expect(screen.getByText('ゆうき')).toBeInTheDocument();
    expect(screen.getByText('さとう')).toBeInTheDocument();
    // サムネ無しの2人 × 空き枠（ギャラリーカード固有）
    expect(screen.getAllByTestId('gallery-empty-slot').length).toBeGreaterThan(0);
  });

  // 一番下までスクロールしたとき最終行が下端に張り付かないよう、Virtuoso の Footer として
  // 余白を末尾に描画する（List へ padding を付けると Virtuoso が仮想化のために書き込む
  // inline style と衝突するため）
  it('一覧の末尾に下余白を描画する', () => {
    renderWithRouter(
      <PeopleCollection
        kind='creator'
        people={people}
        isLoading={false}
        search=''
        onPersonClick={vi.fn()}
      />
    );
    const spacer = screen.getByTestId('people-list-bottom-spacer');
    expect(spacer.className).toContain('h-[calc(1.25rem+env(safe-area-inset-bottom))]');
  });

  it('項目クリックで onPersonClick(id) が呼ばれる', async () => {
    const onPersonClick = vi.fn();
    renderWithRouter(
      <PeopleCollection
        kind='creator'
        people={people}
        isLoading={false}
        search=''
        onPersonClick={onPersonClick}
      />
    );
    await userEvent.click(await screen.findByRole('button', { name: /ゆうき/ }));
    expect(onPersonClick).toHaveBeenCalledWith(1);
  });
});

describe('PeopleCollection: スクロール位置の復元', () => {
  function renderCollection(props?: { storageKey?: string }) {
    return renderWithRouter(
      <PeopleCollection
        kind='creator'
        people={people}
        isLoading={false}
        search=''
        onPersonClick={vi.fn()}
        storageKey={props?.storageKey}
      />
    );
  }

  it('storageKey 付きで保存済み state があれば restoreStateFrom として VirtuosoGrid に渡す', async () => {
    // MemoryRouter の初期表示は navigationType=POP のため復元条件を満たす
    sessionStorage.setItem('grid-state:people:creator:card', JSON.stringify(STUB_SNAPSHOT));
    renderCollection({ storageKey: 'people:creator' });
    await act(async () => {});
    expect(virtuosoCapture.restoreStateFrom).toEqual(STUB_SNAPSHOT);
  });

  it('計測完了時に保存済み scrollTop をスクロール要素へ適用する', async () => {
    sessionStorage.setItem('grid-state:people:creator:card', JSON.stringify(STUB_SNAPSHOT));
    renderCollection({ storageKey: 'people:creator' });
    await act(async () => {});
    expect(virtuosoCapture.scroller?.scrollTop).toBe(1234);
  });

  // iOS WebKit は visibility:hidden 配下の要素への scrollTop 書き込みを落とすことがあるため、
  // readyStateChanged の中（＝まだ隠れている）ではなく、可視化がコミットされた後に適用する
  it('グリッドが可視になってから scrollTop を適用する（readyStateChanged 内では書かない）', async () => {
    sessionStorage.setItem('grid-state:people:creator:card', JSON.stringify(STUB_SNAPSHOT));
    renderCollection({ storageKey: 'people:creator' });
    await act(async () => {});

    const wrapper = virtuosoCapture.scroller?.parentElement as HTMLElement;
    expect(wrapper.style.visibility).toBe('visible');
    expect(virtuosoCapture.scrollTopAtReady).toBe(0); // 計測完了の時点ではまだ書いていない
  });

  it('storageKey が無ければ scrollTop も適用しない', async () => {
    sessionStorage.setItem('grid-state:people:creator:card', JSON.stringify(STUB_SNAPSHOT));
    renderCollection();
    await act(async () => {});
    expect(virtuosoCapture.scroller?.scrollTop).toBe(0);
  });

  it('storageKey が無ければ（絞り込み中・ソート中）復元しない', async () => {
    sessionStorage.setItem('grid-state:people:creator:card', JSON.stringify(STUB_SNAPSHOT));
    renderCollection();
    await act(async () => {});
    expect(virtuosoCapture.restoreStateFrom).toBeNull();
  });

  it('アンマウント時に表示形式付きキーで sessionStorage へ保存する', async () => {
    const { unmount } = renderCollection({ storageKey: 'people:creator' });
    await act(async () => {});
    unmount();
    const saved = sessionStorage.getItem('grid-state:people:creator:card');
    expect(JSON.parse(saved as string)).toMatchObject({ scrollTop: 1234 });
  });
});

describe('PeopleCollection: 先頭に戻るボタン', () => {
  function renderCollection() {
    return renderWithRouter(
      <PeopleCollection
        kind='creator'
        people={people}
        isLoading={false}
        search=''
        onPersonClick={vi.fn()}
      />
    );
  }

  it('先頭にいる間は操作できない', async () => {
    renderCollection();
    await act(async () => {});
    expect(screen.getByRole('button', { name: '先頭に戻る' }).className).toContain('opacity-0');
  });

  it('先頭の項目が描画範囲から外れると表示され、クリックで先頭へ戻る', async () => {
    renderCollection();
    await act(async () => {});
    act(() => virtuosoCapture.rangeChanged?.({ startIndex: 6, endIndex: 12 }));

    const button = screen.getByRole('button', { name: '先頭に戻る' });
    expect(button.className).toContain('opacity-100');
    await userEvent.click(button);
    expect(virtuosoCapture.scrollToIndex).toHaveBeenCalledWith(0);
  });

  it('描画範囲が先頭へ戻ると再び操作できなくなる', async () => {
    renderCollection();
    await act(async () => {});
    act(() => virtuosoCapture.rangeChanged?.({ startIndex: 6, endIndex: 12 }));
    act(() => virtuosoCapture.rangeChanged?.({ startIndex: 0, endIndex: 6 }));
    expect(screen.getByRole('button', { name: '先頭に戻る' }).className).toContain('opacity-0');
  });
});
