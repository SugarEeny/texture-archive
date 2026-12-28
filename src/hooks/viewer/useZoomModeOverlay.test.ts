import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useZoomModeOverlay } from './useZoomModeOverlay';
import { OVERLAY_DURATION_MS } from './viewerZoomConstants';
import type { ViewerZoomMode } from '../../types/viewer';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useZoomModeOverlay', () => {
  it('初回マウント時は visible=false', () => {
    const { result } = renderHook(() => useZoomModeOverlay('fit'));
    expect(result.current.visible).toBe(false);
  });

  it('mode 変化時に visible=true になる', () => {
    const { result, rerender } = renderHook(({ mode }) => useZoomModeOverlay(mode), {
      initialProps: { mode: 'fit' as ViewerZoomMode }
    });
    act(() => {
      rerender({ mode: 'fit-width' });
    });
    expect(result.current.visible).toBe(true);
    expect(result.current.overlayMode).toBe('fit-width');
  });

  it(`${OVERLAY_DURATION_MS}ms 後に visible=false に戻る`, () => {
    const { result, rerender } = renderHook(({ mode }) => useZoomModeOverlay(mode), {
      initialProps: { mode: 'fit' as ViewerZoomMode }
    });
    act(() => {
      rerender({ mode: 'dot' });
    });
    expect(result.current.visible).toBe(true);
    act(() => {
      vi.advanceTimersByTime(OVERLAY_DURATION_MS);
    });
    expect(result.current.visible).toBe(false);
  });

  it('モード変化が重なっても overlayMode は最新の mode を保持', () => {
    const { result, rerender } = renderHook(({ mode }) => useZoomModeOverlay(mode), {
      initialProps: { mode: 'fit' as ViewerZoomMode }
    });
    act(() => {
      rerender({ mode: 'fit-width' });
    });
    act(() => {
      rerender({ mode: 'dot' });
    });
    expect(result.current.overlayMode).toBe('dot');
    expect(result.current.visible).toBe(true);
  });
});
