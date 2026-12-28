import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoSpeedOverlay } from './useVideoSpeedOverlay';
import { OVERLAY_DURATION_MS } from './viewerZoomConstants';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useVideoSpeedOverlay', () => {
  it('初回マウント時は visible=false', () => {
    const { result } = renderHook(() => useVideoSpeedOverlay(1));
    expect(result.current.visible).toBe(false);
  });

  it('rate 変化時に visible=true になる', () => {
    const { result, rerender } = renderHook(({ rate }) => useVideoSpeedOverlay(rate), {
      initialProps: { rate: 1 }
    });
    act(() => {
      rerender({ rate: 1.5 });
    });
    expect(result.current.visible).toBe(true);
    expect(result.current.overlayRate).toBe(1.5);
  });

  it(`${OVERLAY_DURATION_MS}ms 後に visible=false に戻る`, () => {
    const { result, rerender } = renderHook(({ rate }) => useVideoSpeedOverlay(rate), {
      initialProps: { rate: 1 }
    });
    act(() => {
      rerender({ rate: 2 });
    });
    expect(result.current.visible).toBe(true);
    act(() => {
      vi.advanceTimersByTime(OVERLAY_DURATION_MS);
    });
    expect(result.current.visible).toBe(false);
  });

  it('rate が同じ値のままなら visible は変化しない', () => {
    const { result, rerender } = renderHook(({ rate }) => useVideoSpeedOverlay(rate), {
      initialProps: { rate: 1 }
    });
    act(() => {
      rerender({ rate: 1 });
    });
    expect(result.current.visible).toBe(false);
  });

  it('rate 変化が重なっても overlayRate は最新の rate を保持', () => {
    const { result, rerender } = renderHook(({ rate }) => useVideoSpeedOverlay(rate), {
      initialProps: { rate: 1 }
    });
    act(() => {
      rerender({ rate: 1.25 });
    });
    act(() => {
      rerender({ rate: 1.5 });
    });
    expect(result.current.overlayRate).toBe(1.5);
    expect(result.current.visible).toBe(true);
  });
});
