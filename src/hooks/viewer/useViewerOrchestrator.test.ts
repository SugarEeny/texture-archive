import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { ContentDetail } from '../../types/ui';
import type { ViewerSurfaceSettings } from '../../types/viewer';

// jsdom の localStorage はメソッドが不完全なため完全な実装を注入する
const makeLocalStorageMock = () => {
  let store: Record<string, string> = {};
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      store = {};
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (i: number) => Object.keys(store)[i] ?? null
  };
};
const localStorageMock = makeLocalStorageMock();
vi.stubGlobal('localStorage', localStorageMock);

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(), vi.fn()]
}));
vi.mock('./useViewerExitGuard', () => ({ useViewerExitGuard: () => vi.fn() }));
vi.mock('../useTouchSurface', () => ({ useTouchSurface: () => false }));
vi.mock('./useInitialPage', () => ({ useInitialPage: () => 1 }));

const pageMetasMock = vi.hoisted(() =>
  vi.fn().mockReturnValue({
    metas: null,
    naturalSizes: new Map<number, { width: number; height: number }>(),
    isLoading: false,
    error: null
  })
);

vi.mock('./usePageMetas', () => ({ usePageMetas: pageMetasMock }));
vi.mock('./useContainerSize', () => ({ useContainerSize: () => ({ w: 0, h: 0 }) }));
const useViewerProgressMock = vi.hoisted(() => vi.fn());
vi.mock('./usePageViewSession', () => ({ usePageViewSession: () => undefined }));
vi.mock('./useViewerProgress', () => ({ useViewerProgress: useViewerProgressMock }));
vi.mock('./usePagePreload', () => ({ usePagePreload: () => undefined }));
vi.mock('./useSyncPageQuery', () => ({ useSyncPageQuery: () => undefined }));
vi.mock('./useViewerDirectionOverlay', () => ({
  useViewerDirectionOverlay: () => ({ visible: false })
}));
vi.mock('./useScrollPageNavCooldown', () => ({
  useScrollPageNavCooldown: () => false
}));
vi.mock('./useViewerPointerGestures', () => ({
  useViewerPointerGestures: () => ({
    zoomLevel: 1,
    panOffset: { x: 0, y: 0 },
    panBy: vi.fn(),
    zoomSource: 'none' as const,
    isDragging: false
  })
}));
vi.mock('./useViewerWheel', () => ({ useViewerWheel: () => undefined }));
// psdLayers 自体のロジック（木の取得・合成）は usePsdLayerPanel.test.ts が担う。
// ここでは「orchestrator がどのページ番号を対象ページとして渡すか」という配線だけを、
// モックへの呼び出し引数で確かめる（開いていなければ実フックも API を呼ばないので
// モックせずとも安全だが、対象ページの導出結果を直接検証できないため引数を捕まえる）
const usePsdLayerPanelMock = vi.hoisted(() => vi.fn());
vi.mock('./usePsdLayerPanel', () => ({ usePsdLayerPanel: usePsdLayerPanelMock }));
const useViewerKeyboardMock = vi.hoisted(() => vi.fn());
vi.mock('./useViewerKeyboard', () => ({ useViewerKeyboard: useViewerKeyboardMock }));

// Import after mocks
import { useViewerOrchestrator } from './useViewerOrchestrator';
import { usePsdAlwaysShow, resetPsdAlwaysShowForTest } from './usePsdAlwaysShow';

// usePsdAlwaysShow はモジュールレベルキャッシュを持つため、テスト間で値を持ち越さない
beforeEach(() => {
  resetPsdAlwaysShowForTest();
});

// 既存テストは psdLayers の中身を見ないため、閉じた状態の最小限の戻り値を既定にしておく
usePsdLayerPanelMock.mockReturnValue({
  open: false,
  visible: false,
  toggleOpen: vi.fn(),
  close: vi.fn(),
  mode: 'chips',
  setMode: vi.fn(),
  flips: new Set(),
  toggle: vi.fn(),
  reset: vi.fn(),
  pendingIds: new Set(),
  srcOverride: null,
  tree: { data: null, status: 'idle', error: null, retry: vi.fn() },
  composite: { pending: false, error: null, retry: vi.fn() }
});

const minimalContent: ContentDetail = {
  id: 1,
  title: 'テストコンテンツ',
  score: null,
  releaseDate: null,
  releasedAt: null,
  path: null,
  label: null,
  externalId: null,
  url: null,
  thumbnailUrl: null,
  accessedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  contentTypeId: 'manga',
  contentTypeName: '漫画',
  maturityRatingId: 'all',
  maturityRatingLabel: '全年齢',
  platformName: 'テスト',
  platformType: 'purchase',
  publisherName: '',
  publisherId: null,
  seriesTitle: '',
  seriesId: null,
  volNumber: null,
  authorName: '',
  authorId: null,
  subscriptionPlanName: '',
  socialMediaAuthorName: null,
  socialMediaAuthorId: null,
  creatorList: [],
  tags: [],
  files: [],
  progress: [],
  bookmarks: [],
  priceRecords: [],
  childVariants: [],
  uploadState: null,
  parentContent: null,
  progressPercent: null,
  isCompleted: false,
  totalPages: 10,
  relatedSeries: [],
  relations: [],
  nextWork: null,
  variantGroup: []
};

const minimalSettings: ViewerSurfaceSettings = {
  direction: 'ltr',
  layout: 'single',
  imageGap: 0,
  pageMode: 'paged'
};

describe('useViewerOrchestrator', () => {
  it('例外なく初期化される', () => {
    expect(() => {
      renderHook(() =>
        useViewerOrchestrator({
          content: minimalContent,
          settings: minimalSettings,
          updateSettings: vi.fn().mockResolvedValue(undefined)
        })
      );
    }).not.toThrow();
  });

  it('必要なフィールドをすべて返す', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    const orch = result.current;

    expect(orch.canvasRef).toBeDefined();
    expect(orch.contentRef).toBeDefined();
    expect(orch.state).toBeDefined();
    expect(orch.dispatch).toBeTypeOf('function');
    expect(orch.barsVisible).toBe(false);
    expect(orch.setBarsVisible).toBeTypeOf('function');
    expect(orch.nextUpOpen).toBe(false);
    expect(orch.setNextUpOpen).toBeTypeOf('function');
    expect(typeof orch.isTouchSurface).toBe('boolean');
    expect(orch.currentGroup).toBeDefined();
    expect(orch.naturalSizes).toBeDefined();
    expect(orch.zm).toBeDefined();
    expect(orch.coord).toBeDefined();
    expect(typeof orch.zoomLevel).toBe('number');
    expect(orch.panOffset).toBeDefined();
    expect(orch.containerSize).toBeDefined();
    expect(orch.overlayMode == null).toBe(true); // null or undefined initially
    expect(typeof orch.overlayVisible).toBe('boolean');
    expect(typeof orch.directionVisible).toBe('boolean');
    expect(orch.handleClose).toBeTypeOf('function');
    expect(orch.handlePagedTap).toBeTypeOf('function');
    expect(orch.handleSlidePageChange).toBeTypeOf('function');
    expect(orch.handleCommitZoom).toBeTypeOf('function');
    expect(orch.handleFullscreen).toBeTypeOf('function');
    expect(orch.handleUpdateSettings).toBeTypeOf('function');
    expect(orch.zoomInAt).toBeTypeOf('function');
    expect(orch.zoomOutAt).toBeTypeOf('function');
    expect(orch.handleGoto).toBeTypeOf('function');
    expect(typeof orch.scrollFraction).toBe('number');
    expect(orch.setScrollFraction).toBeTypeOf('function');
  });

  it('state.pageNumber が useInitialPage の戻り値 (1) になる', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    expect(result.current.state.pageNumber).toBe(1);
  });

  it('handleCommitZoom を 2 回呼ぶと customScale が積算される (modeScale × ratio)', () => {
    // containerSize={w:0,h:0} のため fitScale=1, 初期 modeScale=1
    // 1回目: ratio=2.0 → target=1.0*2.0=2.0, customScale=2.0, mode='custom'
    // 2回目: ratio=1.5 → target=2.0*1.5=3.0, customScale=3.0
    // バグのある旧実装では2回目も customScale=1.5 になる
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    act(() => {
      result.current.handleCommitZoom(2.0);
    });
    act(() => {
      result.current.handleCommitZoom(1.5);
    });
    expect(result.current.zm.customScale).toBeCloseTo(3.0, 2);
    expect(result.current.zm.mode).toBe('custom');
  });

  it('nextUpOpen=true で PREV を呼ぶと nextUpOpen=false になり pageNumber 不変', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    act(() => {
      result.current.setNextUpOpen(true);
    });
    expect(result.current.nextUpOpen).toBe(true);
    const before = result.current.state.pageNumber;
    act(() => {
      result.current.handleSlidePageChange('prev');
    });
    expect(result.current.nextUpOpen).toBe(false);
    expect(result.current.state.pageNumber).toBe(before);
  });

  it('nextUpOpen=true で NEXT を呼んでも nextUpOpen は true のまま (no-op)', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    act(() => {
      result.current.setNextUpOpen(true);
    });
    act(() => {
      result.current.handleSlidePageChange('next');
    });
    expect(result.current.nextUpOpen).toBe(true);
  });

  it('isModalOpen を省略しても例外なく動作する（デフォルト false）', () => {
    expect(() => {
      renderHook(() =>
        useViewerOrchestrator({
          content: minimalContent,
          settings: minimalSettings,
          updateSettings: vi.fn().mockResolvedValue(undefined)
        })
      );
    }).not.toThrow();
  });

  it('isModalOpen=true を渡すと useViewerKeyboard に true が伝播する', () => {
    useViewerKeyboardMock.mockClear();
    renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined),
        isModalOpen: true
      })
    );
    // useViewerKeyboard(state, dispatch, onClose, onToggleFullscreen, zoomMode, canvasRef, scrollNavDisabled, isModalOpen)
    const lastCall = useViewerKeyboardMock.mock.calls[useViewerKeyboardMock.mock.calls.length - 1];
    expect(lastCall[7]).toBe(true);
  });

  it('isModalOpen=false を渡すと useViewerKeyboard に false が伝播する', () => {
    useViewerKeyboardMock.mockClear();
    renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined),
        isModalOpen: false
      })
    );
    const lastCall = useViewerKeyboardMock.mock.calls[useViewerKeyboardMock.mock.calls.length - 1];
    expect(lastCall[7]).toBe(false);
  });

  // 左右選択のポップメニューは回転サーフェスの中に出るので、isModalOpen（キー抑止・離脱ガード用）が
  // true でも回転は解除しない。解除するかどうかは suspendRotation で別に渡す
  it('suspendRotation=false なら isModalOpen=true でも回転できる', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined),
        isModalOpen: true,
        suspendRotation: false
      })
    );
    act(() => result.current.rotate.toggle());
    expect(result.current.rotate.rotated).toBe(true);
  });

  it('suspendRotation を省略すると isModalOpen に従って回転が解除される', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined),
        isModalOpen: true
      })
    );
    act(() => result.current.rotate.toggle());
    expect(result.current.rotate.rotated).toBe(false);
  });

  it('handleCommitZoom に比 ≤ 1 を渡すと fit モードへ復帰する', () => {
    // fitScale=1, modeScale=1 の初期状態で ratio=0.5 → target=0.5 ≤ fitScale → fit
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    act(() => {
      result.current.handleCommitZoom(0.5);
    });
    expect(result.current.zm.mode).toBe('fit');
  });
});

describe('handleCommitZoom: fit→custom スクロール補正 (useLayoutEffect)', () => {
  beforeEach(() => {
    pageMetasMock.mockReturnValue({
      metas: null,
      naturalSizes: new Map([[1, { width: 800, height: 1200 }]]),
      isLoading: false,
      error: null
    });
  });

  afterEach(() => {
    pageMetasMock.mockReturnValue({
      metas: null,
      naturalSizes: new Map(),
      isLoading: false,
      error: null
    });
  });

  it('fit→custom commit 後 useLayoutEffect で canvasRef.scrollLeft/Top が同期的に補正される', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );

    const mockEl = document.createElement('div');
    Object.defineProperty(mockEl, 'scrollLeft', { value: 0, writable: true, configurable: true });
    Object.defineProperty(mockEl, 'scrollTop', { value: 0, writable: true, configurable: true });
    (result.current.canvasRef as React.MutableRefObject<HTMLDivElement | null>).current = mockEl;

    act(() => {
      result.current.handleCommitZoom(2.0, { x: 100, y: 50 });
    });

    // useLayoutEffect は act() 内で同期的に実行されるため rAF 不要
    // containerSize.w=0, prevModeScale=1, contentW=800, target=2, r=2
    // scrollLeft = (100 - (0 - 800) / 2) * 2 - 100 = 500 * 2 - 100 = 900
    expect(mockEl.scrollLeft).toBe(900);
    // containerSize.h=0, contentH=1200, pinchY=50
    // scrollTop = (50 - (0 - 1200) / 2) * 2 - 50 = 650 * 2 - 50 = 1250
    expect(mockEl.scrollTop).toBe(1250);
  });

  it('custom モードでパン後 fit に戻ると scrollLeft/Top が 0 にリセットされる', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );

    const mockEl = document.createElement('div');
    Object.defineProperty(mockEl, 'scrollLeft', { value: 0, writable: true, configurable: true });
    Object.defineProperty(mockEl, 'scrollTop', { value: 0, writable: true, configurable: true });
    (result.current.canvasRef as React.MutableRefObject<HTMLDivElement | null>).current = mockEl;

    // fit → custom に切り替え
    act(() => {
      result.current.handleCommitZoom(2.0);
    });
    expect(result.current.zm.mode).toBe('custom');

    // custom モードでパンした状態をシミュレート
    mockEl.scrollLeft = 500;
    mockEl.scrollTop = 300;

    // custom → fit に戻す（useResetScrollOnFit が mode 変化を検知してリセット）
    act(() => {
      result.current.handleCommitZoom(0.5); // target = modeScale(2) * 0.5 = 1.0 ≤ fitScale(1) → fit
    });
    expect(result.current.zm.mode).toBe('fit');
    expect(mockEl.scrollLeft).toBe(0);
    expect(mockEl.scrollTop).toBe(0);
  });
});

describe('handleCommitZoom: custom→custom スクロール補正 (oldScrollLeft 反映)', () => {
  beforeEach(() => {
    pageMetasMock.mockReturnValue({
      metas: null,
      naturalSizes: new Map([[1, { width: 800, height: 1200 }]]),
      isLoading: false,
      error: null
    });
  });

  afterEach(() => {
    pageMetasMock.mockReturnValue({
      metas: null,
      naturalSizes: new Map(),
      isLoading: false,
      error: null
    });
  });

  it('custom モード + scrollLeft=200 の状態で commit すると oldScrollLeft を反映した scrollLeft になる', () => {
    // containerSize={w:0,h:0}, contentW=800, contentH=1200
    // 1回目 commit(2.0): fit→custom, modeScale=2, scrollLeft=0 (初期)
    // 2回目 commit(1.5, {x:100,y:50}): custom→custom, scrollLeft=200
    //   prevMode='custom', oldW=800*2=1600 > 0=containerW → imageLeftOld=-200
    //   r=1.5, left=(100-(-200))*1.5 - 100 = 300*1.5 - 100 = 350
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );

    const mockEl = document.createElement('div');
    Object.defineProperty(mockEl, 'scrollLeft', { value: 0, writable: true, configurable: true });
    Object.defineProperty(mockEl, 'scrollTop', { value: 0, writable: true, configurable: true });
    (result.current.canvasRef as React.MutableRefObject<HTMLDivElement | null>).current = mockEl;

    // 1回目: fit→custom (scrollLeft=0)
    act(() => {
      result.current.handleCommitZoom(2.0, { x: 100, y: 50 });
    });
    expect(result.current.zm.mode).toBe('custom');

    // ユーザがスクロールした状態を再現
    mockEl.scrollLeft = 200;
    mockEl.scrollTop = 0;

    // 2回目: custom→custom
    act(() => {
      result.current.handleCommitZoom(1.5, { x: 100, y: 50 });
    });

    expect(mockEl.scrollLeft).toBe(350);
  });

  it('fit→custom 初回 commit (scrollLeft=0) の計算式は従来通り', () => {
    // containerSize.w=0, prevMode='fit', oldW=800*1=800 > 0
    // prevMode='fit' なので centered 式: imageLeftOld = (0 - 800) / 2 = -400
    // r=2, left=(100-(-400))*2 - 100 = 500*2 - 100 = 900 (Phase 3 既存テストと同値)
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );

    const mockEl = document.createElement('div');
    Object.defineProperty(mockEl, 'scrollLeft', { value: 0, writable: true, configurable: true });
    Object.defineProperty(mockEl, 'scrollTop', { value: 0, writable: true, configurable: true });
    (result.current.canvasRef as React.MutableRefObject<HTMLDivElement | null>).current = mockEl;

    act(() => {
      result.current.handleCommitZoom(2.0, { x: 100, y: 50 });
    });

    expect(mockEl.scrollLeft).toBe(900);
    expect(mockEl.scrollTop).toBe(1250);
  });

  describe('sliderDir', () => {
    it('ttb+scroll → sliderDir は ltr', () => {
      const { result } = renderHook(() =>
        useViewerOrchestrator({
          content: minimalContent,
          settings: { ...minimalSettings, direction: 'ttb', pageMode: 'scroll' },
          updateSettings: vi.fn().mockResolvedValue(undefined)
        })
      );
      expect(result.current.sliderDir).toBe('ltr');
    });

    it('ページめくり+rtl → sliderDir は rtl', () => {
      const { result } = renderHook(() =>
        useViewerOrchestrator({
          content: minimalContent,
          settings: { ...minimalSettings, direction: 'rtl', pageMode: 'paged' },
          updateSettings: vi.fn().mockResolvedValue(undefined)
        })
      );
      expect(result.current.sliderDir).toBe('rtl');
    });

    it('ttb+paged → sliderDir は ltr', () => {
      const { result } = renderHook(() =>
        useViewerOrchestrator({
          content: minimalContent,
          settings: { ...minimalSettings, direction: 'ttb', pageMode: 'paged' },
          updateSettings: vi.fn().mockResolvedValue(undefined)
        })
      );
      expect(result.current.sliderDir).toBe('ltr');
    });
  });
});

describe('isVerticalScrollActive', () => {
  it('direction=ttb・pageMode=scroll・mode=fit → true', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: { ...minimalSettings, direction: 'ttb', pageMode: 'scroll' },
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    expect(result.current.isVerticalScrollActive).toBe(true);
  });

  it('direction=ttb・pageMode=scroll で handleCommitZoom(2.0) 後（mode=custom）→ false', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: { ...minimalSettings, direction: 'ttb', pageMode: 'scroll' },
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    act(() => {
      result.current.handleCommitZoom(2.0);
    });
    expect(result.current.zm.mode).toBe('custom');
    expect(result.current.isVerticalScrollActive).toBe(false);
    // custom 時は coord.effectiveScale が customScale に追従し 200% 固定にならない
    expect(result.current.coord.effectiveScale).toBeCloseTo(2.0, 2);
  });

  it('direction=ttb・pageMode=paged → false', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: { ...minimalSettings, direction: 'ttb', pageMode: 'paged' },
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    expect(result.current.isVerticalScrollActive).toBe(false);
  });

  it('direction=ltr・pageMode=paged → false', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: { ...minimalSettings, direction: 'ltr', pageMode: 'paged' },
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    expect(result.current.isVerticalScrollActive).toBe(false);
  });
});

describe('handleGoto', () => {
  it('paged モード: state.pageNumber を更新し snapToPageRef は呼ばない', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: { ...minimalSettings, direction: 'ltr', pageMode: 'paged' },
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    const snapSpy = vi.fn();
    result.current.snapToPageRef.current = snapSpy;
    act(() => {
      result.current.handleGoto(5);
    });
    expect(result.current.state.pageNumber).toBe(5);
    expect(snapSpy).not.toHaveBeenCalled();
  });

  it('ttb+scroll モード: state.pageNumber を更新し snapToPageRef.current も呼ぶ', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: minimalContent,
        settings: { ...minimalSettings, direction: 'ttb', pageMode: 'scroll' },
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    const snapSpy = vi.fn();
    result.current.snapToPageRef.current = snapSpy;
    act(() => {
      result.current.handleGoto(5);
    });
    expect(result.current.state.pageNumber).toBe(5);
    expect(snapSpy).toHaveBeenCalledWith(5, 'instant');
  });

  describe('読了フラグ（useViewerProgress の第3引数）', () => {
    /** 直近の useViewerProgress 呼び出しに渡された isFinished */
    const lastIsFinished = () => useViewerProgressMock.mock.calls.at(-1)?.[2];

    it('spread の奇数ページ作品で最終グループに到達すると true を送る', () => {
      // totalPages=5 / coverPages=1 → single(1) / pair(2,3) / pair(4,5) の3グループ。
      // 最終グループの head は 4 なので pageNumber は 5 に到達しない
      const { result } = renderHook(() =>
        useViewerOrchestrator({
          content: { ...minimalContent, totalPages: 5 },
          settings: { ...minimalSettings, layout: 'spread' },
          updateSettings: vi.fn().mockResolvedValue(undefined)
        })
      );
      act(() => {
        result.current.handleGoto(4);
      });
      expect(result.current.state.pageNumber).toBe(4);
      expect(lastIsFinished()).toBe(true);
    });

    it('最終グループから戻ると false ではなく undefined を送る', () => {
      // false を送るとサーバ側が書き込んでしまい、完読済みの作品を読み返した瞬間にフラグが消える
      const { result } = renderHook(() =>
        useViewerOrchestrator({
          content: { ...minimalContent, totalPages: 5 },
          settings: { ...minimalSettings, layout: 'spread' },
          updateSettings: vi.fn().mockResolvedValue(undefined)
        })
      );
      act(() => {
        result.current.handleGoto(4);
      });
      act(() => {
        result.current.handleGoto(2);
      });
      expect(lastIsFinished()).toBeUndefined();
    });

    it('single レイアウトでは最終ページで true を送る', () => {
      const { result } = renderHook(() =>
        useViewerOrchestrator({
          content: { ...minimalContent, totalPages: 5 },
          settings: minimalSettings,
          updateSettings: vi.fn().mockResolvedValue(undefined)
        })
      );
      act(() => {
        result.current.handleGoto(5);
      });
      expect(lastIsFinished()).toBe(true);
    });
  });
});

describe('psd ページの forceSingle 合成', () => {
  it('spread レイアウトでも psd ページは単独表示になる（隣のページとペアにしない）', () => {
    // 2ページ目が psd。強制しなければ coverPages=1 → single(1) / pair(2,3) / single(4) になるはず
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: {
          ...minimalContent,
          contentTypeId: 'image',
          totalPages: 4,
          files: [
            { fileIndex: 0, fileName: 'p1.png', length: null, fileSize: null },
            { fileIndex: 1, fileName: 'p2.psd', length: null, fileSize: null },
            { fileIndex: 2, fileName: 'p3.png', length: null, fileSize: null },
            { fileIndex: 3, fileName: 'p4.png', length: null, fileSize: null }
          ]
        },
        settings: { ...minimalSettings, layout: 'spread' },
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    expect(result.current.groups).toEqual([
      { kind: 'single', page: 1 },
      { kind: 'single', page: 2 },
      { kind: 'pair', right: 3, left: 4 }
    ]);
  });
});

describe('psd レイヤーパネルの対象ページ導出（usePsdLayerPanel への配線）', () => {
  const psdContent: ContentDetail = {
    ...minimalContent,
    contentTypeId: 'image',
    totalPages: 4,
    files: [
      { fileIndex: 0, fileName: 'p1.png', length: null, fileSize: null },
      { fileIndex: 1, fileName: 'p2.psd', length: null, fileSize: null },
      { fileIndex: 2, fileName: 'p3.png', length: null, fileSize: null },
      { fileIndex: 3, fileName: 'p4.png', length: null, fileSize: null }
    ]
  };

  const lastTargetPage = () => usePsdLayerPanelMock.mock.calls.at(-1)?.[1];

  it('psd でないページ（jpg）では null を渡す', () => {
    renderHook(() =>
      useViewerOrchestrator({
        content: psdContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    // 初期ページは 1（p1.png、psd ではない）
    expect(usePsdLayerPanelMock).toHaveBeenCalledWith(psdContent.id, null);
    expect(lastTargetPage()).toBeNull();
  });

  it('psd ページでも未表示（reveal していない）間は null を渡す', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: psdContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    act(() => {
      result.current.handleGoto(2); // p2.psd（未表示のまま）
    });
    expect(lastTargetPage()).toBeNull();
  });

  it('表示済みの psd ページでは対象ページ番号を渡す', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: psdContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    act(() => {
      result.current.psdReveal.reveal(2);
      result.current.handleGoto(2);
    });
    expect(lastTargetPage()).toBe(2);
  });
});

describe('psd 常に表示（usePsdAlwaysShow の配線）', () => {
  const psdContent: ContentDetail = {
    ...minimalContent,
    contentTypeId: 'image',
    totalPages: 4,
    files: [
      { fileIndex: 0, fileName: 'p1.png', length: null, fileSize: null },
      { fileIndex: 1, fileName: 'p2.psd', length: null, fileSize: null },
      { fileIndex: 2, fileName: 'p3.png', length: null, fileSize: null },
      { fileIndex: 3, fileName: 'p4.png', length: null, fileSize: null }
    ]
  };

  beforeEach(() => {
    // このファイルの localStorageMock はテスト間で共有のため、このブロックで書いた
    // 設定値が後続テストへ漏れないよう明示的に消す
    localStorageMock.removeItem('ta:viewer:psdAlwaysShow');
  });

  it('設定が既定（オフ）なら reveal していない psd ページは hidden のまま', () => {
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: psdContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    expect(result.current.psdReveal.isHidden(2)).toBe(true);
  });

  it('localStorage の設定が ON なら開いた時点で psd ページの hidden が空', () => {
    localStorageMock.setItem('ta:viewer:psdAlwaysShow', 'true');
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: psdContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    expect(result.current.psdReveal.hidden.size).toBe(0);
    expect(result.current.psdReveal.isHidden(2)).toBe(false);
  });

  it('別インスタンス（設定画面相当）で常に表示に切り替えると、開いたままのビューアーへ即時反映される', () => {
    const settingsInstance = renderHook(() => usePsdAlwaysShow());
    const { result } = renderHook(() =>
      useViewerOrchestrator({
        content: psdContent,
        settings: minimalSettings,
        updateSettings: vi.fn().mockResolvedValue(undefined)
      })
    );
    expect(result.current.psdReveal.isHidden(2)).toBe(true);

    act(() => {
      settingsInstance.result.current.setAlwaysShow(true);
    });

    expect(result.current.psdReveal.isHidden(2)).toBe(false);
  });
});
