import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerBottomArea } from './ViewerBottomArea';
import type { useViewerOrchestrator } from '../../hooks/viewer/useViewerOrchestrator';
import type { usePageInfoFlow } from '../../hooks/viewer/usePageInfoFlow';
import type { useViewerBookmarks } from '../../hooks/viewer/useViewerBookmarks';
import type { PsdLayerPanelResult } from '../../hooks/viewer/usePsdLayerPanel';
import type { ContentDetail } from '../../types/ui';

// MiniPlayer は Router / 再生 Context に依存するためスタブ化する（ViewerFloatingBottomPanel.test と同じ理由）
vi.mock('../MiniPlayer', () => ({
  MiniPlayer: () => <div data-testid='mini-player-stub' />
}));
// useDiffStrip が内部で使う useNavigate だけ外部依存として差し替える
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));

const content = { id: 1, totalPages: 10 } as unknown as ContentDetail;

const flow = {
  selecting: false,
  selectedPage: 3,
  open: false,
  listOpen: false,
  listTab: 'pages',
  target: 'bookmark',
  begin: vi.fn(),
  openList: vi.fn(),
  setListTab: vi.fn(),
  openPage: vi.fn(),
  selectPage: vi.fn(),
  cancel: vi.fn(),
  setOpen: vi.fn(),
  setListOpen: vi.fn()
} as unknown as ReturnType<typeof usePageInfoFlow>;

const bk = {
  bookmarks: [],
  handleAdd: vi.fn(),
  handleUpdate: vi.fn(),
  handleDelete: vi.fn()
} as unknown as ReturnType<typeof useViewerBookmarks>;

const psdLayersDefault: PsdLayerPanelResult = {
  open: false,
  visible: false,
  toggleOpen: vi.fn(),
  close: vi.fn(),
  mode: 'chips',
  setMode: vi.fn(),
  flips: new Set<number>(),
  toggle: vi.fn(),
  reset: vi.fn(),
  pendingIds: new Set<number>(),
  srcOverride: null,
  tree: { data: null, status: 'idle', error: null, retry: vi.fn() },
  composite: { pending: false, error: null, retry: vi.fn() }
};

interface OrchOverrides {
  psdTargetPage?: number | null;
  psdLayers?: Partial<PsdLayerPanelResult>;
  isTouchSurface?: boolean;
  diffGroups?: {
    groups: { groupNo: number; pages: { contentId: number; page: number }[] }[];
    loaded: boolean;
  };
  pageNumber?: number;
}

function makeOrch(overrides: OrchOverrides = {}) {
  return {
    state: { pageNumber: overrides.pageNumber ?? 3, direction: 'ltr', isFullscreen: false },
    sliderDir: 'ltr',
    barsVisible: true,
    handleGoto: vi.fn(),
    isVerticalScrollActive: false,
    scrollFraction: 0,
    zm: { mode: 'fit', setMode: vi.fn() },
    verticalEffectiveScale: 1,
    dpr: 1,
    coord: { effectiveScale: 1, canZoomIn: true, canZoomOut: false },
    zoomInAt: vi.fn(),
    zoomOutAt: vi.fn(),
    handleFullscreen: vi.fn(),
    rotate: { rotated: false, toggle: vi.fn() },
    diffGroups: overrides.diffGroups ?? { groups: [], loaded: true },
    psdTargetPage: overrides.psdTargetPage ?? null,
    psdLayers: { ...psdLayersDefault, ...overrides.psdLayers },
    isTouchSurface: overrides.isTouchSurface ?? false
  } as unknown as ReturnType<typeof useViewerOrchestrator>;
}

function renderArea(orchOverrides: OrchOverrides = {}) {
  return render(
    <ViewerBottomArea
      content={content}
      orch={makeOrch(orchOverrides)}
      flow={flow}
      bk={bk}
      currentPages={[orchOverrides.pageNumber ?? 3]}
      displayPages={[orchOverrides.pageNumber ?? 3]}
      variantMembers={[]}
      compact={false}
      showFullscreen={false}
      showRotate={false}
    />
  );
}

describe('ViewerBottomArea', () => {
  it('対象ページが無ければレイヤーのチップを出さない', () => {
    renderArea({ psdTargetPage: null });
    expect(screen.queryByRole('button', { name: 'レイヤー' })).toBeNull();
  });

  it('表示済みの psd（対象ページあり）でだけレイヤーのチップを出す', () => {
    renderArea({ psdTargetPage: 3 });
    expect(screen.getByRole('button', { name: 'レイヤー' })).toBeInTheDocument();
  });

  it('レイヤーのチップをクリックすると psdLayers.toggleOpen が呼ばれる', () => {
    const toggleOpen = vi.fn();
    renderArea({ psdTargetPage: 3, psdLayers: { toggleOpen } });
    fireEvent.click(screen.getByRole('button', { name: 'レイヤー' }));
    expect(toggleOpen).toHaveBeenCalledTimes(1);
  });

  it('レイヤーの帯（above）は差分の帯より上に積む', () => {
    const diffGroups = {
      groups: [
        {
          groupNo: 1,
          pages: [
            { contentId: 1, page: 3 },
            { contentId: 1, page: 4 }
          ]
        }
      ],
      loaded: true
    };
    renderArea({
      psdTargetPage: 3,
      psdLayers: { visible: true, mode: 'chips' },
      diffGroups,
      pageNumber: 3
    });

    // 差分の帯を開く（既定は閉じている）
    fireEvent.click(screen.getByRole('button', { name: '差分 1 / 2' }));

    const layerNode = screen.getByText('レイヤーを読み込んでいます');
    const diffCloseNode = screen.getByRole('button', { name: '差分の帯を閉じる' });
    // layerNode が diffCloseNode より前（DOM 上で先）に来る = レイヤーが上
    expect(
      layerNode.compareDocumentPosition(diffCloseNode) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('mode="chips" のときは帯（ViewerLayerStrip）を above に出す', () => {
    renderArea({ psdTargetPage: 3, psdLayers: { visible: true, mode: 'chips' } });
    expect(screen.getByText('レイヤーを読み込んでいます')).toBeInTheDocument();
  });

  it('PC（isTouchSurface=false）で mode="tree" のときは木（ViewerLayerTree）をその場に出す', () => {
    const { container } = renderArea({
      psdTargetPage: 3,
      psdLayers: { visible: true, mode: 'tree' },
      isTouchSurface: false
    });
    const closeBtn = screen.getByRole('button', { name: 'すべてのレイヤーを閉じる' });
    // portal ではなく render コンテナの中にある
    expect(container.contains(closeBtn)).toBe(true);
  });

  it('タッチ端末で mode="tree" のときは木ではなく ViewerLayerSheet を document.body へ portal で出す', () => {
    const { container } = renderArea({
      psdTargetPage: 3,
      psdLayers: { visible: true, mode: 'tree' },
      isTouchSurface: true
    });
    const closeBtn = screen.getByRole('button', { name: 'すべてのレイヤーを閉じる' });
    // render コンテナの外（document.body 直下の portal）にある
    expect(container.contains(closeBtn)).toBe(false);
    expect(document.body.contains(closeBtn)).toBe(true);
  });

  it('psdLayers.visible=false のときは帯も木も出さない', () => {
    renderArea({ psdTargetPage: 3, psdLayers: { visible: false } });
    expect(screen.queryByText('レイヤーを読み込んでいます')).toBeNull();
    expect(screen.queryByRole('button', { name: 'すべてのレイヤーを閉じる' })).toBeNull();
  });
});
