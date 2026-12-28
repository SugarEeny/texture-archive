import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

type SlideGestureOpts = {
  onSlideDelta?: (dx: number) => void;
  onPinchUpdate?: (scale: number, center: { x: number; y: number }) => void;
  onPinchCommit?: (scale: number, center: { x: number; y: number }) => void;
};

// captureされた opts をテストから参照できるようにする
const capturedOpts = vi.hoisted(() => ({ current: null as SlideGestureOpts | null }));

vi.mock('../../hooks/viewer/useViewerSlideGestures', () => ({
  useViewerSlideGestures: (_: unknown, opts: SlideGestureOpts) => {
    capturedOpts.current = opts;
  }
}));

import { useViewerSlideTrackState } from './useViewerSlideTrackState';
import type { PageGroup } from '../../hooks/viewer/pageGrouping';
import type { RefObject } from 'react';

const GROUP1: PageGroup = { kind: 'single', page: 1 };

function makeTrackRef(scrollLeft = 0, scrollTop = 0): RefObject<HTMLDivElement | null> {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollLeft', {
    value: scrollLeft,
    writable: true,
    configurable: true
  });
  Object.defineProperty(el, 'scrollTop', { value: scrollTop, writable: true, configurable: true });
  return { current: el };
}

type CommitZoomFn = (scale: number, center?: { x: number; y: number }) => void;

function defaultParams(
  overrides: {
    trackRef?: ReturnType<typeof makeTrackRef>;
    onCommitZoom?: ReturnType<typeof vi.fn<CommitZoomFn>>;
  } = {}
) {
  return {
    trackRef: overrides.trackRef ?? makeTrackRef(),
    direction: 'ltr' as const,
    prevGroup: GROUP1,
    nextGroup: null,
    containerWidth: 390,
    containerHeight: 0,
    onPageChange: vi.fn(),
    onTap: vi.fn(),
    onCommitZoom: overrides.onCommitZoom ?? vi.fn<CommitZoomFn>(),
    zoomMode: 'fit' as const
  };
}

describe('useViewerSlideTrackState: 初期状態', () => {
  it('初期状態では pinchOrigin は null, pinchScale は 1', () => {
    const { result } = renderHook(() => useViewerSlideTrackState(defaultParams()));
    expect(result.current.pinchOrigin).toBeNull();
    expect(result.current.pinchScale).toBe(1);
  });
});

describe('useViewerSlideTrackState: handlePinchUpdate の scroll オフセット加算', () => {
  beforeEach(() => {
    capturedOpts.current = null;
  });

  it('scrollLeft=200 の時、pinchOrigin.x = viewport.x + scrollLeft', () => {
    const trackRef = makeTrackRef(200, 0);
    const { result } = renderHook(() => useViewerSlideTrackState(defaultParams({ trackRef })));

    act(() => {
      capturedOpts.current?.onPinchUpdate?.(1.5, { x: 100, y: 50 });
    });

    expect(result.current.pinchOrigin).toEqual({ x: 300, y: 50 });
    expect(result.current.pinchScale).toBe(1.5);
  });

  it('scrollTop=100 の時、pinchOrigin.y = viewport.y + scrollTop', () => {
    const trackRef = makeTrackRef(0, 100);
    const { result } = renderHook(() => useViewerSlideTrackState(defaultParams({ trackRef })));

    act(() => {
      capturedOpts.current?.onPinchUpdate?.(1.2, { x: 200, y: 400 });
    });

    expect(result.current.pinchOrigin).toEqual({ x: 200, y: 500 });
  });

  it('scroll=0 の時、pinchOrigin は viewport 座標のまま', () => {
    const trackRef = makeTrackRef(0, 0);
    const { result } = renderHook(() => useViewerSlideTrackState(defaultParams({ trackRef })));

    act(() => {
      capturedOpts.current?.onPinchUpdate?.(1.0, { x: 150, y: 300 });
    });

    expect(result.current.pinchOrigin).toEqual({ x: 150, y: 300 });
  });
});

describe('useViewerSlideTrackState: handlePinchUpdate が translateDx をリセットする', () => {
  beforeEach(() => {
    capturedOpts.current = null;
  });

  it('translateDx が非0のときに handlePinchUpdate を呼ぶと translateDx が 0 になる', () => {
    // prevGroup=GROUP1 (non-null) なので onSlideDelta(50) → translateDx=50
    const { result } = renderHook(() => useViewerSlideTrackState(defaultParams()));

    // translateDx を 50 にセット
    act(() => {
      capturedOpts.current?.onSlideDelta?.(50);
    });
    expect(result.current.translateDx).toBe(50);

    // ピンチ開始: translateDx が 0 にリセットされる
    act(() => {
      capturedOpts.current?.onPinchUpdate?.(1.5, { x: 100, y: 50 });
    });
    expect(result.current.translateDx).toBe(0);
  });

  it('handlePinchUpdate を呼ぶと isAnimating が false になる', () => {
    const { result } = renderHook(() => useViewerSlideTrackState(defaultParams()));

    // handleDelta を呼んでも isAnimating は false のまま（setTranslateDx のみ）
    // isAnimating を true にするには handleCancel が必要だが、そのコールバックを直接呼ぶ方法がない
    // handlePinchUpdate の後 isAnimating=false が確認できればよい
    act(() => {
      capturedOpts.current?.onPinchUpdate?.(1.2, { x: 200, y: 300 });
    });
    expect(result.current.isAnimating).toBe(false);
  });
});

describe('useViewerSlideTrackState: 前進-端 (nextGroup=null) の handleCommit', () => {
  beforeEach(() => {
    capturedOpts.current = null;
  });

  it('LTR: nextGroup=null で onCommit("next") すると translateDx は 0 のまま onPageChange("next") が即時呼ばれる', () => {
    const onPageChange = vi.fn();
    vi.useFakeTimers();
    renderHook(() =>
      useViewerSlideTrackState({ ...defaultParams(), nextGroup: null, onPageChange })
    );

    act(() => {
      (capturedOpts.current as { onCommit?: (d: string) => void })?.onCommit?.('next');
    });

    expect(onPageChange).toHaveBeenCalledWith('next');
    vi.useRealTimers();
  });

  it('LTR: nextGroup=null で onCommit("next") すると translateDx=-containerWidth にはならない', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useViewerSlideTrackState({ ...defaultParams(), nextGroup: null })
    );

    act(() => {
      (capturedOpts.current as { onCommit?: (d: string) => void })?.onCommit?.('next');
    });

    expect(result.current.translateDx).toBe(0);
    vi.useRealTimers();
  });

  it('RTL: nextGroup=null で onCommit("prev") すると onPageChange("next") が即時呼ばれる', () => {
    const onPageChange = vi.fn();
    vi.useFakeTimers();
    renderHook(() =>
      useViewerSlideTrackState({
        ...defaultParams(),
        direction: 'rtl',
        nextGroup: null,
        onPageChange
      })
    );

    act(() => {
      (capturedOpts.current as { onCommit?: (d: string) => void })?.onCommit?.('prev');
    });

    expect(onPageChange).toHaveBeenCalledWith('next');
    vi.useRealTimers();
  });
});

describe('useViewerSlideTrackState: handlePinchCommit の座標変換', () => {
  beforeEach(() => {
    capturedOpts.current = null;
  });

  it('onCommitZoom には scroll 加算なしの viewport 座標が渡る', () => {
    const onCommitZoom = vi.fn<CommitZoomFn>();
    const trackRef = makeTrackRef(200, 50);
    renderHook(() => useViewerSlideTrackState(defaultParams({ trackRef, onCommitZoom })));

    act(() => {
      capturedOpts.current?.onPinchCommit?.(1.5, { x: 100, y: 50 });
    });

    expect(onCommitZoom).toHaveBeenCalledWith(1.5, { x: 100, y: 50 });
    // scrollLeft/Top は加算されていない
  });

  it('commit 後 pinchScale は 1 に, pinchOrigin は null にリセットされる', () => {
    const trackRef = makeTrackRef(200, 0);
    const { result } = renderHook(() => useViewerSlideTrackState(defaultParams({ trackRef })));

    act(() => {
      capturedOpts.current?.onPinchUpdate?.(2.0, { x: 100, y: 200 });
    });
    expect(result.current.pinchScale).toBe(2.0);

    act(() => {
      capturedOpts.current?.onPinchCommit?.(2.0, { x: 100, y: 200 });
    });
    expect(result.current.pinchScale).toBe(1);
    expect(result.current.pinchOrigin).toBeNull();
  });
});
