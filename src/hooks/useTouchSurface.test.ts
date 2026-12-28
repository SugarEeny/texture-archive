import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useTouchSurface } from './useTouchSurface';

function mockMatchMedia(isCoarse: boolean) {
  const mql = {
    matches: isCoarse,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  };
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mql));
  return mql;
}

describe('useTouchSurface', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('pointer:coarse かつ幅 < 1024 で true を返す', () => {
    mockMatchMedia(true);
    Object.defineProperty(window, 'innerWidth', { value: 768, writable: true, configurable: true });
    const { result } = renderHook(() => useTouchSurface());
    expect(result.current).toBe(true);
  });

  it('pointer:coarse でも幅 >= 1024 で false を返す', () => {
    mockMatchMedia(true);
    Object.defineProperty(window, 'innerWidth', {
      value: 1280,
      writable: true,
      configurable: true
    });
    const { result } = renderHook(() => useTouchSurface());
    expect(result.current).toBe(false);
  });

  it('pointer:fine なら幅に関わらず false を返す', () => {
    mockMatchMedia(false);
    Object.defineProperty(window, 'innerWidth', { value: 375, writable: true, configurable: true });
    const { result } = renderHook(() => useTouchSurface());
    expect(result.current).toBe(false);
  });

  it('resize イベントで値が更新される', () => {
    mockMatchMedia(true);
    Object.defineProperty(window, 'innerWidth', { value: 768, writable: true, configurable: true });
    const { result } = renderHook(() => useTouchSurface());
    expect(result.current).toBe(true);

    act(() => {
      Object.defineProperty(window, 'innerWidth', {
        value: 1280,
        writable: true,
        configurable: true
      });
      window.dispatchEvent(new Event('resize'));
    });
    expect(result.current).toBe(false);
  });

  it('pointer:coarse の change イベントで値が更新される', () => {
    const mql = mockMatchMedia(false);
    Object.defineProperty(window, 'innerWidth', { value: 768, writable: true, configurable: true });
    const { result } = renderHook(() => useTouchSurface());
    expect(result.current).toBe(false);

    act(() => {
      mql.matches = true;
      const changeHandler = mql.addEventListener.mock.calls[0]?.[1];
      changeHandler?.({ matches: true });
    });
    expect(result.current).toBe(true);
  });
});
