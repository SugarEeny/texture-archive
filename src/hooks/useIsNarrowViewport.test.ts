import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useIsNarrowViewport, NARROW_VIEWPORT_QUERY } from './useIsNarrowViewport';

function mockMatchMedia(matches: boolean) {
  const mql = {
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  };
  const matchMediaSpy = vi.fn().mockReturnValue(mql);
  vi.stubGlobal('matchMedia', matchMediaSpy);
  return { mql, matchMediaSpy };
}

describe('useIsNarrowViewport', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('SP 幅（クエリが matches）なら true を返す', () => {
    mockMatchMedia(true);
    const { result } = renderHook(() => useIsNarrowViewport());
    expect(result.current).toBe(true);
  });

  it('PC 幅（クエリが matches しない）なら false を返す', () => {
    mockMatchMedia(false);
    const { result } = renderHook(() => useIsNarrowViewport());
    expect(result.current).toBe(false);
  });

  it('change イベントで値が更新される', () => {
    const { mql } = mockMatchMedia(false);
    const { result } = renderHook(() => useIsNarrowViewport());
    expect(result.current).toBe(false);

    act(() => {
      mql.matches = true;
      const changeHandler = mql.addEventListener.mock.calls[0]?.[1];
      changeHandler?.({ matches: true });
    });
    expect(result.current).toBe(true);
  });

  it('Tailwind v4 の max-lg: と同じ式でクエリを張る', () => {
    const { matchMediaSpy } = mockMatchMedia(false);
    renderHook(() => useIsNarrowViewport());
    expect(NARROW_VIEWPORT_QUERY).toBe('(width < 64rem)');
    expect(matchMediaSpy).toHaveBeenCalledWith(NARROW_VIEWPORT_QUERY);
  });
});
