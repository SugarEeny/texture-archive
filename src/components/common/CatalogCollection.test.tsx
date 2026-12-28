import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect, useRef } from 'react';
import { render, screen, act } from '@testing-library/react';
import type { ListRange } from 'react-virtuoso';
import { MemoryRouter } from 'react-router-dom';
import { CatalogCollection } from './CatalogCollection';

// 表示形式の切替で渡る位置（initialTopMostItemIndex）と、描画範囲の通知（rangeChanged）を
// テストから検証・発火できるよう捕捉する
const virtuosoCapture = vi.hoisted(() => ({
  initialTopMostItemIndex: undefined as number | undefined,
  rangeChanged: undefined as ((range: ListRange) => void) | undefined
}));

// VirtuosoGrid は jsdom で動かないのでモック。totalCount 件を itemContent で展開し、
// 渡された List / Item / Footer をそのまま使い、マウント後に readyStateChanged(true) を返す
vi.mock('react-virtuoso', () => ({
  VirtuosoGrid: ({
    totalCount,
    itemContent,
    components,
    readyStateChanged,
    initialTopMostItemIndex,
    rangeChanged
  }: {
    totalCount: number;
    itemContent: (index: number) => React.ReactNode;
    components?: {
      List?: React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;
      Item?: React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;
      Footer?: React.ComponentType;
    };
    readyStateChanged?: (ready: boolean) => void;
    initialTopMostItemIndex?: number;
    rangeChanged?: (range: ListRange) => void;
  }) => {
    // initialTopMostItemIndex は Virtuoso が初期化時だけ読む prop なので、マウント時の値だけを捕捉する
    const isFirstRender = useRef(true);
    if (isFirstRender.current) {
      isFirstRender.current = false;
      virtuosoCapture.initialTopMostItemIndex = initialTopMostItemIndex;
    }
    virtuosoCapture.rangeChanged = rangeChanged;
    useEffect(() => {
      readyStateChanged?.(true);
    }, [readyStateChanged]);
    const List = components?.List ?? 'div';
    const Item = components?.Item ?? 'div';
    const Footer = components?.Footer;
    return (
      <List data-testid='stub-list'>
        {Array.from({ length: totalCount }, (_, i) => (
          <Item key={i}>{itemContent(i)}</Item>
        ))}
        {Footer && <Footer />}
      </List>
    );
  }
}));

// 幅の判定はレイアウトを持たない jsdom では測れないため、結果だけを差し替える
const narrowModeState = vi.hoisted(() => ({ isNarrow: false }));
vi.mock('../../hooks/usePeopleListNarrowMode', () => ({
  usePeopleListNarrowMode: () => ({ containerRef: vi.fn(), isNarrow: narrowModeState.isNarrow })
}));

beforeEach(() => {
  narrowModeState.isNarrow = false;
  sessionStorage.clear();
  virtuosoCapture.initialTopMostItemIndex = undefined;
});

const CARD = 'grid grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] gap-3';

function setup(over: Partial<React.ComponentProps<typeof CatalogCollection>> = {}) {
  const renderItem = vi.fn((i: number) => <span>項目{i}</span>);
  render(
    <MemoryRouter>
      <CatalogCollection
        itemCount={2}
        viewMode='card'
        isLoading={false}
        search=''
        renderItem={renderItem}
        cardGridClassName={CARD}
        {...over}
      />
    </MemoryRouter>
  );
  return { renderItem };
}

describe('CatalogCollection', () => {
  it('項目数ぶん renderItem を呼び、card では渡された card 用 class のグリッドになる', () => {
    const { renderItem } = setup();
    expect(screen.getByText('項目0')).toBeInTheDocument();
    expect(screen.getByText('項目1')).toBeInTheDocument();
    expect(renderItem).toHaveBeenCalledWith(0, 'card');
    expect(screen.getByTestId('stub-list').className).toBe(CARD);
  });

  it('下余白スペーサーの testid を差し替えられる', () => {
    setup({ bottomSpacerTestId: 'my-spacer' });
    expect(screen.getByTestId('my-spacer')).toBeInTheDocument();
  });

  it('読み込み中はスピナーを出し、項目を出さない', () => {
    setup({ isLoading: true });
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
    expect(screen.queryByText('項目0')).toBeNull();
  });

  it('0 件は空状態。検索語があれば「一致するデータがありません」', () => {
    setup({ itemCount: 0, search: 'あ' });
    expect(screen.getByText('「あ」に一致するデータがありません')).toBeInTheDocument();
  });

  it('0 件で検索語なしは「データがありません」', () => {
    setup({ itemCount: 0 });
    expect(screen.getByText('データがありません')).toBeInTheDocument();
  });

  it('list で幅が十分なら行として描き、card 用の class は使わない', () => {
    const { renderItem } = setup({ viewMode: 'list' });
    expect(renderItem).toHaveBeenCalledWith(0, 'list');
    expect(screen.getByTestId('stub-list').className).not.toBe(CARD);
  });

  it('list でもコンテナ幅が狭いとカードへ戻す', () => {
    narrowModeState.isNarrow = true;
    const { renderItem } = setup({ viewMode: 'list' });
    expect(renderItem).toHaveBeenCalledWith(0, 'card');
    expect(renderItem).not.toHaveBeenCalledWith(0, 'list');
    expect(screen.getByTestId('stub-list').className).toBe(CARD);
  });

  it('表示形式を切り替えると直前に見えていた index を initialTopMostItemIndex として渡す', async () => {
    const renderItem = (i: number) => <span>項目{i}</span>;
    const ui = (viewMode: 'card' | 'list') => (
      <MemoryRouter>
        <CatalogCollection
          itemCount={20}
          viewMode={viewMode}
          isLoading={false}
          search=''
          renderItem={renderItem}
          cardGridClassName={CARD}
          storageKey='catalog:test'
        />
      </MemoryRouter>
    );
    const { rerender } = render(ui('list'));
    await act(async () => {});
    act(() => virtuosoCapture.rangeChanged?.({ startIndex: 12, endIndex: 19 }));

    rerender(ui('card'));
    await act(async () => {});
    expect(virtuosoCapture.initialTopMostItemIndex).toBe(12);
  });
});
