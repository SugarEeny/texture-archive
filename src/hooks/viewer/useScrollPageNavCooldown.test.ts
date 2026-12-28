import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useScrollPageNavCooldown } from './useScrollPageNavCooldown';
import { SCROLL_NAV_COOLDOWN_MS } from './viewerZoomConstants';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useScrollPageNavCooldown', () => {
  it('初回マウント時は disabled=false', () => {
    const { result } = renderHook(() => useScrollPageNavCooldown(1));
    expect(result.current).toBe(false);
  });

  it('pageNumber 変化で disabled=true になる', () => {
    const { result, rerender } = renderHook(({ p }) => useScrollPageNavCooldown(p), {
      initialProps: { p: 1 }
    });
    act(() => {
      rerender({ p: 2 });
    });
    expect(result.current).toBe(true);
  });

  it(`${SCROLL_NAV_COOLDOWN_MS}ms 後に disabled=false に戻る`, () => {
    const { result, rerender } = renderHook(({ p }) => useScrollPageNavCooldown(p), {
      initialProps: { p: 1 }
    });
    act(() => {
      rerender({ p: 2 });
    });
    act(() => {
      vi.advanceTimersByTime(SCROLL_NAV_COOLDOWN_MS);
    });
    expect(result.current).toBe(false);
  });
});
