import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ViewerLayerSheet } from './ViewerLayerSheet';
import { CLOSE_ANIM_MS } from '../../../hooks/useBottomSheetDrag';
import { VIEWER_INTERACTIVE_ATTR } from '../../../hooks/viewer/gestureCore';
import type { PsdLayerNodeDto } from '../../../types/psdLayers';
import type { PsdLayerPanelTreeState } from '../../../hooks/viewer/usePsdLayerPanel';

const LAYERS: PsdLayerNodeDto[] = [
  {
    id: 1,
    name: '表情',
    kind: 'group',
    visible: true,
    renderable: true,
    clipped: false,
    thumb: 0,
    children: [
      {
        id: 2,
        name: '笑顔',
        kind: 'layer',
        visible: true,
        renderable: true,
        clipped: false,
        thumb: 1
      }
    ]
  },
  {
    id: 5,
    name: '効果_汗',
    kind: 'layer',
    visible: true,
    renderable: true,
    clipped: false,
    thumb: 4
  }
];

function makeTree(overrides: Partial<PsdLayerPanelTreeState>): PsdLayerPanelTreeState {
  return { data: null, status: 'idle', error: null, retry: vi.fn(), ...overrides };
}

const READY_TREE = makeTree({
  status: 'ready',
  data: { stamp: 'stampA', nodeCount: 3, thumbs: { columns: 4 }, layers: LAYERS }
});

interface Overrides {
  tree?: PsdLayerPanelTreeState;
  flips?: ReadonlySet<number>;
  toggle?: (id: number) => void;
  pendingIds?: ReadonlySet<number>;
  reset?: () => void;
  close?: () => void;
  open?: boolean;
}

function renderSheet(overrides: Overrides = {}) {
  const props = {
    tree: READY_TREE,
    flips: new Set<number>(),
    toggle: vi.fn(),
    pendingIds: new Set<number>(),
    reset: vi.fn(),
    close: vi.fn(),
    contentId: 1,
    page: 5,
    open: true,
    ...overrides
  };
  return { ...render(<ViewerLayerSheet {...props} />), props };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('ViewerLayerSheet', () => {
  it('見出しは常に「すべてのレイヤー」を出す', () => {
    renderSheet({ tree: makeTree({ status: 'loading' }) });
    expect(screen.getByText('すべてのレイヤー')).toBeInTheDocument();
  });

  it('読み込み中（idle/loading）は「レイヤーを読み込んでいます」を出す', () => {
    renderSheet({ tree: makeTree({ status: 'loading' }) });
    expect(screen.getByText('レイヤーを読み込んでいます')).toBeInTheDocument();
  });

  it('失敗: 見出し・理由・再試行を出し、クリックで tree.retry が呼ばれる', () => {
    const retry = vi.fn();
    renderSheet({ tree: makeTree({ status: 'error', error: '対応していない形式です', retry }) });
    expect(screen.getByText('このファイルのレイヤーを読み込めませんでした')).toBeInTheDocument();
    expect(screen.getByText('対応していない形式です')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '再試行' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('0件: 「レイヤーがありません」を出す', () => {
    renderSheet({
      tree: makeTree({
        status: 'ready',
        data: { stamp: 's', nodeCount: 0, thumbs: { columns: 1 }, layers: [] }
      })
    });
    expect(screen.getByText('レイヤーがありません')).toBeInTheDocument();
  });

  it('件数バッジは countLayers（グループを除く）', () => {
    renderSheet();
    expect(screen.getByText('2')).toBeInTheDocument(); // 笑顔・効果_汗
  });

  it('既定で第1階層のグループが開き、行（ViewerLayerTreeRow 流用）を描く', () => {
    renderSheet();
    expect(screen.getByText('笑顔')).toBeInTheDocument();
    expect(screen.getByText('効果_汗')).toBeInTheDocument();
  });

  it('行は ViewerLayerTreeRow の size="sm"（38px・目17px・文字14px）で描く', () => {
    const { container } = renderSheet();
    expect(container.querySelector('.h-\\[38px\\]')).toBeTruthy();
    expect(screen.getByRole('button', { name: '笑顔 の表示を切り替える' })).toHaveClass(
      'size-[17px]'
    );
    expect(screen.getByText('笑顔')).toHaveClass('text-[14px]');
  });

  it('目のクリックで toggle(id) が呼ばれる', () => {
    const toggle = vi.fn();
    renderSheet({ toggle });
    fireEvent.click(screen.getByRole('button', { name: '笑顔 の表示を切り替える' }));
    expect(toggle).toHaveBeenCalledWith(2);
  });

  it('「元に戻す」クリックで reset が呼ばれる', () => {
    const reset = vi.fn();
    renderSheet({ reset });
    fireEvent.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('× クリックはスライドアニメーション後に close を呼ぶ（即座には呼ばない）', () => {
    const close = vi.fn();
    renderSheet({ close });
    fireEvent.click(screen.getByRole('button', { name: 'すべてのレイヤーを閉じる' }));
    expect(close).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('取っ手を下へ大きくドラッグして離すと、アニメーション後に close を呼ぶ', () => {
    const close = vi.fn();
    const { container } = renderSheet({ close });
    const handle = container.querySelector('.touch-none') as HTMLElement;

    fireEvent.pointerDown(handle, { clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 800, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientY: 800, pointerId: 1 });

    expect(close).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('ルートに操作部品の印（VIEWER_INTERACTIVE_ATTR）と pointer-events-auto を付ける', () => {
    const { container } = renderSheet();
    const root = container.querySelector(`[${VIEWER_INTERACTIVE_ATTR}]`);
    expect(root).toBeTruthy();
    expect(root).toHaveClass('pointer-events-auto');
  });

  it('クリックは親へ伝播しない（stopPropagation）', () => {
    const parentClick = vi.fn();
    const { container } = render(
      <div onClick={parentClick}>
        <ViewerLayerSheet
          tree={READY_TREE}
          flips={new Set()}
          toggle={vi.fn()}
          pendingIds={new Set()}
          reset={vi.fn()}
          close={vi.fn()}
          contentId={1}
          page={5}
          open
        />
      </div>
    );
    const root = container.querySelector(`[${VIEWER_INTERACTIVE_ATTR}]`) as HTMLElement;
    fireEvent.click(root);
    expect(parentClick).not.toHaveBeenCalled();
  });

  it('z-[75] と fixed 配置のクラスを持つ（浮遊パネル z-[70] より前）', () => {
    const { container } = renderSheet();
    const root = container.querySelector(`[${VIEWER_INTERACTIVE_ATTR}]`) as HTMLElement;
    expect(root.className).toContain('z-[75]');
    expect(root.className).toContain('fixed');
    expect(root.className).toContain('h-[74vh]');
  });
});
