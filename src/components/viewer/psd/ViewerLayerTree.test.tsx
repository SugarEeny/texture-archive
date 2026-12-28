import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerLayerTree } from './ViewerLayerTree';
import { VIEWER_INTERACTIVE_ATTR } from '../../../hooks/viewer/gestureCore';
import type { PsdLayerNodeDto } from '../../../types/psdLayers';
import type { PsdLayerPanelTreeState } from '../../../hooks/viewer/usePsdLayerPanel';

// 表情(depth0,group,既定open) > 笑顔(leaf) / サブ(depth1,group,既定close) > 深い子(depth2,leaf)
// 効果_汗(depth0,単独レイヤー。表情の後に続くので区切り線の境目になる)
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
        name: 'サブ',
        kind: 'group',
        visible: true,
        renderable: true,
        clipped: false,
        thumb: 2,
        children: [
          {
            id: 4,
            name: '深い子',
            kind: 'layer',
            visible: true,
            renderable: true,
            clipped: false,
            thumb: 3
          }
        ]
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
  data: { stamp: 'stampA', nodeCount: 5, thumbs: { columns: 4 }, layers: LAYERS }
});

interface Overrides {
  tree?: PsdLayerPanelTreeState;
  flips?: ReadonlySet<number>;
  toggle?: (id: number) => void;
  pendingIds?: ReadonlySet<number>;
  reset?: () => void;
  close?: () => void;
  setMode?: (mode: 'chips' | 'tree') => void;
}

function renderTree(overrides: Overrides = {}) {
  const props = {
    tree: READY_TREE,
    flips: new Set<number>(),
    toggle: vi.fn(),
    pendingIds: new Set<number>(),
    reset: vi.fn(),
    close: vi.fn(),
    setMode: vi.fn(),
    contentId: 1,
    page: 5,
    ...overrides
  };
  return { ...render(<ViewerLayerTree {...props} />), props };
}

describe('ViewerLayerTree', () => {
  it('見出しは常に「すべてのレイヤー」を出す', () => {
    renderTree({ tree: makeTree({ status: 'loading' }) });
    expect(screen.getByText('すべてのレイヤー')).toBeInTheDocument();
  });

  it('読み込み中（idle/loading）は「レイヤーを読み込んでいます」を出す', () => {
    renderTree({ tree: makeTree({ status: 'loading' }) });
    expect(screen.getByText('レイヤーを読み込んでいます')).toBeInTheDocument();
  });

  it('失敗: 見出し・理由・再試行を出し、クリックで tree.retry が呼ばれる', () => {
    const retry = vi.fn();
    renderTree({ tree: makeTree({ status: 'error', error: '対応していない形式です', retry }) });
    expect(screen.getByText('このファイルのレイヤーを読み込めませんでした')).toBeInTheDocument();
    expect(screen.getByText('対応していない形式です')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '再試行' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('0件: 「レイヤーがありません」を出す', () => {
    renderTree({
      tree: makeTree({
        status: 'ready',
        data: { stamp: 's', nodeCount: 0, thumbs: { columns: 1 }, layers: [] }
      })
    });
    expect(screen.getByText('レイヤーがありません')).toBeInTheDocument();
  });

  it('件数バッジは countLayers（グループを除く）', () => {
    renderTree();
    // 笑顔・深い子・効果_汗 の3件（表情・サブはグループなので除く）
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('既定で第1階層のグループだけ開く（深い子は既定で非表示）', () => {
    renderTree();
    expect(screen.getByText('笑顔')).toBeInTheDocument();
    expect(screen.getByText('サブ')).toBeInTheDocument();
    expect(screen.queryByText('深い子')).toBeNull();
  });

  it('サブの開閉シェブロンをクリックすると深い子が現れる', () => {
    renderTree();
    fireEvent.click(screen.getByRole('button', { name: 'サブ を開く' }));
    expect(screen.getByText('深い子')).toBeInTheDocument();
  });

  it('第1階層でグループの後に単独レイヤーが続く境目に区切り線を出す', () => {
    const { container } = renderTree();
    // 表情(group) の直後に続く効果_汗(layer) の手前だけに1本
    expect(container.querySelectorAll('.border-t').length).toBe(2); // 見出し下の区切り + この1本
  });

  it('目のクリックで toggle(id) が呼ばれる', () => {
    const toggle = vi.fn();
    renderTree({ toggle });
    fireEvent.click(screen.getByRole('button', { name: '笑顔 の表示を切り替える' }));
    expect(toggle).toHaveBeenCalledWith(2);
  });

  it('合成待ち（pendingIds）の行にスピナーを出す', () => {
    const { container } = renderTree({ pendingIds: new Set([2]) });
    const smileRow = screen.getByText('笑顔').closest('.h-9') as HTMLElement;
    expect(smileRow.querySelector('[data-slot="brand-spinner"]')).toBeTruthy();
    // 他の行には出ない
    const effectRow = screen.getByText('効果_汗').closest('.h-9') as HTMLElement;
    expect(effectRow.querySelector('[data-slot="brand-spinner"]')).toBeNull();
    void container;
  });

  it('「元に戻す」クリックで reset が呼ばれる', () => {
    const reset = vi.fn();
    renderTree({ reset });
    fireEvent.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('「チップ表示に戻る」クリックで setMode("chips") が呼ばれる', () => {
    const setMode = vi.fn();
    renderTree({ setMode });
    fireEvent.click(screen.getByRole('button', { name: 'チップ表示に戻る' }));
    expect(setMode).toHaveBeenCalledWith('chips');
  });

  it('× クリックで close が呼ばれる', () => {
    const close = vi.fn();
    renderTree({ close });
    fireEvent.click(screen.getByRole('button', { name: 'すべてのレイヤーを閉じる' }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('ルートに操作部品の印（VIEWER_INTERACTIVE_ATTR）と pointer-events-auto を付ける', () => {
    const { container } = renderTree();
    const root = container.querySelector(`[${VIEWER_INTERACTIVE_ATTR}]`);
    expect(root).toBeTruthy();
    expect(root).toHaveClass('pointer-events-auto');
  });

  it('クリックは親へ伝播しない（stopPropagation）', () => {
    const parentClick = vi.fn();
    const { container } = render(
      <div onClick={parentClick}>
        <ViewerLayerTree
          tree={READY_TREE}
          flips={new Set()}
          toggle={vi.fn()}
          pendingIds={new Set()}
          reset={vi.fn()}
          close={vi.fn()}
          setMode={vi.fn()}
          contentId={1}
          page={5}
        />
      </div>
    );
    const root = container.querySelector(`[${VIEWER_INTERACTIVE_ATTR}]`) as HTMLElement;
    fireEvent.click(root);
    expect(parentClick).not.toHaveBeenCalled();
  });
});
