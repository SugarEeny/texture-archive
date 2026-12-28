import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerLayerStrip } from './ViewerLayerStrip';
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
      },
      {
        id: 3,
        name: '照れ',
        kind: 'layer',
        visible: false,
        renderable: true,
        clipped: false,
        thumb: 2
      },
      {
        id: 4,
        name: '調整',
        kind: 'layer',
        visible: true,
        renderable: false,
        clipped: false,
        thumb: 3
      }
    ]
  },
  {
    id: 5,
    name: '衣装',
    kind: 'group',
    visible: false,
    renderable: true,
    clipped: false,
    thumb: 4,
    children: [
      {
        id: 6,
        name: '制服',
        kind: 'layer',
        visible: true,
        renderable: true,
        clipped: false,
        thumb: 5
      }
    ]
  }
];

function makeTree(overrides: Partial<PsdLayerPanelTreeState>): PsdLayerPanelTreeState {
  return { data: null, status: 'idle', error: null, retry: vi.fn(), ...overrides };
}

const READY_TREE = makeTree({
  status: 'ready',
  data: { stamp: 'stampA', nodeCount: 6, thumbs: { columns: 4 }, layers: LAYERS }
});

interface RenderOverrides {
  tree?: PsdLayerPanelTreeState;
  flips?: ReadonlySet<number>;
  toggle?: (id: number) => void;
  pendingIds?: ReadonlySet<number>;
  close?: () => void;
  setMode?: (mode: 'chips' | 'tree') => void;
}

function renderStrip(overrides: RenderOverrides = {}) {
  const props = {
    tree: READY_TREE,
    flips: new Set<number>(),
    toggle: vi.fn(),
    pendingIds: new Set<number>(),
    close: vi.fn(),
    setMode: vi.fn(),
    ...overrides
  };
  const utils = render(<ViewerLayerStrip {...props} />);
  return { ...utils, props };
}

describe('ViewerLayerStrip', () => {
  it('読み込み中（idle/loading）は「レイヤーを読み込んでいます」を出し、すべてのレイヤーは出さない', () => {
    renderStrip({ tree: makeTree({ status: 'idle' }) });
    expect(screen.getByText('レイヤーを読み込んでいます')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'すべてのレイヤー' })).toBeNull();

    const { unmount } = renderStrip({ tree: makeTree({ status: 'loading' }) });
    expect(screen.getAllByText('レイヤーを読み込んでいます').length).toBeGreaterThan(0);
    unmount();
  });

  it('失敗: 見出し・理由・再試行を出し、クリックで tree.retry が呼ばれる', () => {
    const retry = vi.fn();
    renderStrip({ tree: makeTree({ status: 'error', error: '対応していない形式です', retry }) });
    expect(screen.getByText('このファイルのレイヤーを読み込めませんでした')).toBeInTheDocument();
    expect(screen.getByText('対応していない形式です')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'すべてのレイヤー' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '再試行' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('0件: 「レイヤーがありません」を出し、すべてのレイヤーは出さない', () => {
    renderStrip({
      tree: makeTree({
        status: 'ready',
        data: { stamp: 's', nodeCount: 0, thumbs: { columns: 1 }, layers: [] }
      })
    });
    expect(screen.getByText('レイヤーがありません')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'すべてのレイヤー' })).toBeNull();
  });

  it('グループが無い: ピルもメッセージも出さず「すべてのレイヤー」だけ出す', () => {
    const noGroupLayers: PsdLayerNodeDto[] = [
      {
        id: 1,
        name: '背景',
        kind: 'layer',
        visible: true,
        renderable: true,
        clipped: false,
        thumb: 0
      }
    ];
    renderStrip({
      tree: makeTree({
        status: 'ready',
        data: { stamp: 's', nodeCount: 1, thumbs: { columns: 1 }, layers: noGroupLayers }
      })
    });
    expect(screen.getByRole('button', { name: 'すべてのレイヤー' })).toBeInTheDocument();
    expect(screen.queryByText('レイヤーがありません')).toBeNull();
    expect(screen.queryByText('レイヤーを読み込んでいます')).toBeNull();
  });

  it('表示: グループ見出しとピルを出し、ON/OFF/親非表示/無効/合成待ちを反映する', () => {
    renderStrip({ flips: new Set(), pendingIds: new Set([2]) });

    expect(screen.getByText('表情')).toBeInTheDocument();
    expect(screen.getByText('衣装')).toBeInTheDocument();

    const smile = screen.getByRole('button', { name: '笑顔' }); // ON
    expect(smile).toHaveAttribute('aria-pressed', 'true');
    expect(smile).toHaveClass('bg-primary-soft');
    expect(smile.querySelector('[data-slot="brand-spinner"]')).toBeTruthy(); // pendingIds に含む

    const shy = screen.getByRole('button', { name: '照れ' }); // OFF
    expect(shy).toHaveAttribute('aria-pressed', 'false');
    expect(shy).not.toHaveClass('bg-primary-soft');

    const adjust = screen.getByRole('button', { name: '調整' }); // renderable:false
    expect(adjust).toBeDisabled();
    expect(adjust).toHaveClass('opacity-45');

    const uniform = screen.getByRole('button', { name: '制服' }); // 親（衣装）が非表示
    expect(uniform).toHaveClass('opacity-50');

    expect(screen.getByRole('button', { name: 'すべてのレイヤー' })).toBeInTheDocument();
  });

  it('ピルのクリックで toggle(id) が呼ばれる', () => {
    const toggle = vi.fn();
    renderStrip({ toggle });
    fireEvent.click(screen.getByRole('button', { name: '照れ' }));
    expect(toggle).toHaveBeenCalledWith(3);
  });

  it('「すべてのレイヤー」クリックで setMode("tree") が呼ばれる', () => {
    const setMode = vi.fn();
    renderStrip({ setMode });
    fireEvent.click(screen.getByRole('button', { name: 'すべてのレイヤー' }));
    expect(setMode).toHaveBeenCalledWith('tree');
  });

  it('× クリックで close が呼ばれる', () => {
    const close = vi.fn();
    renderStrip({ close });
    fireEvent.click(screen.getByRole('button', { name: 'レイヤーの帯を閉じる' }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('帯のルートに操作部品の印（VIEWER_INTERACTIVE_ATTR）と pointer-events-auto を付ける', () => {
    const { container } = renderStrip();
    const root = container.querySelector(`[${VIEWER_INTERACTIVE_ATTR}]`);
    expect(root).toBeTruthy();
    expect(root).toHaveClass('pointer-events-auto');
  });

  it('帯のクリックは親へ伝播しない（stopPropagation）', () => {
    const parentClick = vi.fn();
    const { container } = render(
      <div onClick={parentClick}>
        <ViewerLayerStrip
          tree={READY_TREE}
          flips={new Set()}
          toggle={vi.fn()}
          pendingIds={new Set()}
          close={vi.fn()}
          setMode={vi.fn()}
        />
      </div>
    );
    const root = container.querySelector(`[${VIEWER_INTERACTIVE_ATTR}]`) as HTMLElement;
    fireEvent.click(root);
    expect(parentClick).not.toHaveBeenCalled();
  });

  it('SP: 「すべてのレイヤー」はアイコンだけの 32px、× は 24x32 のクラスを持つ', () => {
    renderStrip();
    const treeBtn = screen.getByRole('button', { name: 'すべてのレイヤー' });
    expect(treeBtn.className).toContain('max-sm:size-8');
    const closeBtn = screen.getByRole('button', { name: 'レイヤーの帯を閉じる' });
    expect(closeBtn.className).toContain('max-sm:h-8');
    expect(closeBtn.className).toContain('max-sm:w-6');
  });

  it('SP: ピルの列の右端をフェードする mask-image を持つ', () => {
    const { container } = renderStrip();
    const scroller = container.querySelector('.overflow-x-auto');
    expect(scroller?.className).toContain('max-sm:[mask-image:');
  });

  describe('ピル列のホイール（useHorizontalWheelScroll の配線）', () => {
    // jsdom はレイアウトを持たず scrollWidth/clientWidth が常に 0 のため、明示的に作る
    function getOverflowingScroller(container: HTMLElement): HTMLElement {
      const scroller = container.querySelector('.overflow-x-auto') as HTMLElement;
      Object.defineProperty(scroller, 'scrollWidth', { value: 1000, configurable: true });
      Object.defineProperty(scroller, 'clientWidth', { value: 500, configurable: true });
      Object.defineProperty(scroller, 'scrollLeft', {
        value: 0,
        writable: true,
        configurable: true
      });
      return scroller;
    }

    it('はみ出しているときホイールで scrollLeft が動く', () => {
      const { container } = renderStrip();
      const scroller = getOverflowingScroller(container);
      fireEvent.wheel(scroller, { deltaY: 40 });
      expect(scroller.scrollLeft).toBe(40);
    });

    it('はみ出していなければ scrollLeft は動かない', () => {
      const { container } = renderStrip();
      const scroller = container.querySelector('.overflow-x-auto') as HTMLElement;
      // scrollWidth/clientWidth とも既定の 0（はみ出していない）のまま
      Object.defineProperty(scroller, 'scrollLeft', {
        value: 0,
        writable: true,
        configurable: true
      });
      fireEvent.wheel(scroller, { deltaY: 40 });
      expect(scroller.scrollLeft).toBe(0);
    });

    it('ページ送り側（親の wheel ハンドラ）へは渡さない', () => {
      const { container } = renderStrip();
      const scroller = getOverflowingScroller(container);
      const parentHandler = vi.fn();
      document.addEventListener('wheel', parentHandler);
      fireEvent.wheel(scroller, { deltaY: 40 });
      document.removeEventListener('wheel', parentHandler);
      expect(parentHandler).not.toHaveBeenCalled();
    });
  });
});
