import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useViewerDirectionOverlay } from './useViewerDirectionOverlay';
import { DIRECTION_OVERLAY_DISPLAY_MS } from './viewerZoomConstants';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useViewerDirectionOverlay', () => {
  it('初回マウント時は visible=true', () => {
    const { result } = renderHook(() => useViewerDirectionOverlay());
    expect(result.current.visible).toBe(true);
  });

  it(`${DIRECTION_OVERLAY_DISPLAY_MS}ms 後に visible=false になる`, () => {
    const { result } = renderHook(() => useViewerDirectionOverlay());
    expect(result.current.visible).toBe(true);
    act(() => {
      vi.advanceTimersByTime(DIRECTION_OVERLAY_DISPLAY_MS);
    });
    expect(result.current.visible).toBe(false);
  });

  it('アンマウント時にタイマーがクリアされる', () => {
    const { unmount } = renderHook(() => useViewerDirectionOverlay());
    unmount();
    expect(() =>
      act(() => {
        vi.runAllTimers();
      })
    ).not.toThrow();
  });
});

describe('useViewerDirectionOverlay - ready フラグ', () => {
  it('ready=false の間は visible=false のまま', () => {
    const { result } = renderHook(() => useViewerDirectionOverlay('key', false));
    expect(result.current.visible).toBe(false);
    act(() => {
      vi.advanceTimersByTime(DIRECTION_OVERLAY_DISPLAY_MS);
    });
    expect(result.current.visible).toBe(false);
  });

  it('ready が false→true に変わると visible=true になり、1500ms 後に false', () => {
    let ready = false;
    const { result, rerender } = renderHook(() => useViewerDirectionOverlay('key', ready));
    expect(result.current.visible).toBe(false);

    ready = true;
    rerender();
    expect(result.current.visible).toBe(true);

    act(() => {
      vi.advanceTimersByTime(DIRECTION_OVERLAY_DISPLAY_MS);
    });
    expect(result.current.visible).toBe(false);
  });

  it('ready=true（デフォルト）は既存挙動と変わらず初回 visible=true', () => {
    const { result } = renderHook(() => useViewerDirectionOverlay('key'));
    expect(result.current.visible).toBe(true);
  });
});
