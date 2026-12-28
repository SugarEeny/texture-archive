import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoVolumeOverlay } from './useVideoVolumeOverlay';
import { OVERLAY_DURATION_MS } from './viewerZoomConstants';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useVideoVolumeOverlay', () => {
  it('初回マウント時は visible=false', () => {
    const { result } = renderHook(() => useVideoVolumeOverlay(0.5, false));
    expect(result.current.visible).toBe(false);
  });

  it('volume 変化時に visible=true かつ overlayPercent が新値になる', () => {
    const { result, rerender } = renderHook(
      ({ volume, muted }) => useVideoVolumeOverlay(volume, muted),
      { initialProps: { volume: 0.5, muted: false } }
    );
    act(() => {
      rerender({ volume: 0.55, muted: false });
    });
    expect(result.current.visible).toBe(true);
    expect(result.current.overlayPercent).toBe(55);
  });

  it(`${OVERLAY_DURATION_MS}ms 後に visible=false に戻る`, () => {
    const { result, rerender } = renderHook(
      ({ volume, muted }) => useVideoVolumeOverlay(volume, muted),
      { initialProps: { volume: 0.5, muted: false } }
    );
    act(() => {
      rerender({ volume: 0.6, muted: false });
    });
    expect(result.current.visible).toBe(true);
    act(() => {
      vi.advanceTimersByTime(OVERLAY_DURATION_MS);
    });
    expect(result.current.visible).toBe(false);
  });

  it('同値のままなら visible は変化しない', () => {
    const { result, rerender } = renderHook(
      ({ volume, muted }) => useVideoVolumeOverlay(volume, muted),
      { initialProps: { volume: 0.5, muted: false } }
    );
    act(() => {
      rerender({ volume: 0.5, muted: false });
    });
    expect(result.current.visible).toBe(false);
  });

  it('muted を true にすると visible=true かつ overlayMuted=true', () => {
    const { result, rerender } = renderHook(
      ({ volume, muted }) => useVideoVolumeOverlay(volume, muted),
      { initialProps: { volume: 0.5, muted: false } }
    );
    act(() => {
      rerender({ volume: 0.5, muted: true });
    });
    expect(result.current.visible).toBe(true);
    expect(result.current.overlayMuted).toBe(true);
    expect(result.current.overlayPercent).toBe(0);
  });

  it('変化が連続しても最新の percent を保持し visible=true', () => {
    const { result, rerender } = renderHook(
      ({ volume, muted }) => useVideoVolumeOverlay(volume, muted),
      { initialProps: { volume: 0.5, muted: false } }
    );
    act(() => {
      rerender({ volume: 0.55, muted: false });
    });
    act(() => {
      rerender({ volume: 0.6, muted: false });
    });
    expect(result.current.overlayPercent).toBe(60);
    expect(result.current.visible).toBe(true);
  });
});
