import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useCoarsePointer } from './useCoarsePointer';

function mockMatchMedia(isCoarse: boolean) {
  const mql = {
    matches: isCoarse,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  };
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mql));
  return mql;
}

describe('useCoarsePointer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('pointer:coarse なら true を返す', () => {
    mockMatchMedia(true);
    Object.defineProperty(window, 'innerWidth', { value: 375, writable: true, configurable: true });
    const { result } = renderHook(() => useCoarsePointer());
    expect(result.current).toBe(true);
  });

  it('pointer:fine なら幅が狭くても false を返す', () => {
    mockMatchMedia(false);
    Object.defineProperty(window, 'innerWidth', { value: 375, writable: true, configurable: true });
    const { result } = renderHook(() => useCoarsePointer());
    expect(result.current).toBe(false);
  });

  // useTouchSurface（幅 < 1024 も条件）との違い: iPad 横向きのような広いタッチ端末でも true
  it('幅 1280 でも pointer:coarse なら true を返す', () => {
    mockMatchMedia(true);
    Object.defineProperty(window, 'innerWidth', {
      value: 1280,
      writable: true,
      configurable: true
    });
    const { result } = renderHook(() => useCoarsePointer());
    expect(result.current).toBe(true);
  });

  it('pointer:coarse の change イベントで値が更新される', () => {
    const mql = mockMatchMedia(false);
    const { result } = renderHook(() => useCoarsePointer());
    expect(result.current).toBe(false);

    act(() => {
      mql.matches = true;
      const changeHandler = mql.addEventListener.mock.calls[0]?.[1];
      changeHandler?.({ matches: true });
    });
    expect(result.current).toBe(true);
  });
});
