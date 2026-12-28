import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useIsLandscape } from './useIsLandscape';

type MqListener = (e: { matches: boolean }) => void;

function mockMq(matches: boolean) {
  const listeners: MqListener[] = [];
  const mq = {
    matches,
    addEventListener: vi.fn((_: string, cb: MqListener) => listeners.push(cb)),
    removeEventListener: vi.fn()
  };
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mq));
  return listeners;
}

describe('useIsLandscape', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('landscape のとき true を返す', () => {
    mockMq(true);
    const { result } = renderHook(() => useIsLandscape());
    expect(result.current).toBe(true);
  });

  it('portrait のとき false を返す', () => {
    mockMq(false);
    const { result } = renderHook(() => useIsLandscape());
    expect(result.current).toBe(false);
  });

  it('change イベントで値が更新される', () => {
    const listeners = mockMq(false);
    const { result } = renderHook(() => useIsLandscape());
    expect(result.current).toBe(false);
    act(() => listeners.forEach((l) => l({ matches: true })));
    expect(result.current).toBe(true);
  });
});
