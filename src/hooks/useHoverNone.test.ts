import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useHoverNone } from './useHoverNone';

function stubMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  const queries: string[] = [];
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => {
      queries.push(query);
      return {
        get matches() {
          return matches;
        },
        media: query,
        addEventListener: (_: string, l: () => void) => listeners.add(l),
        removeEventListener: (_: string, l: () => void) => listeners.delete(l)
      };
    })
  );
  return {
    queries,
    set(v: boolean) {
      matches = v;
      listeners.forEach((l) => l());
    }
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useHoverNone', () => {
  it('(hover: none) に一致すれば true', () => {
    const mm = stubMatchMedia(true);
    const { result } = renderHook(() => useHoverNone());
    expect(result.current).toBe(true);
    expect(mm.queries).toContain('(hover: none)');
  });

  it('一致しなければ false', () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useHoverNone());
    expect(result.current).toBe(false);
  });

  it('change で更新される', () => {
    const mm = stubMatchMedia(false);
    const { result } = renderHook(() => useHoverNone());
    act(() => mm.set(true));
    expect(result.current).toBe(true);
  });

  it('アンマウント後は購読が外れる', () => {
    const mm = stubMatchMedia(false);
    const { result, unmount } = renderHook(() => useHoverNone());
    unmount();
    expect(() => act(() => mm.set(true))).not.toThrow();
    expect(result.current).toBe(false);
  });
});
