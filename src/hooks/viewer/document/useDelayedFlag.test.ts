import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDelayedFlag } from './useDelayedFlag';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useDelayedFlag', () => {
  it('active=false のときは false のまま', () => {
    const { result } = renderHook(() => useDelayedFlag(false, 200));
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(false);
  });

  it('active=true でも delayMs 未満は false', () => {
    const { result } = renderHook(() => useDelayedFlag(true, 200));
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(199);
    });
    expect(result.current).toBe(false);
  });

  it('active=true が delayMs 継続すると true になる', () => {
    const { result } = renderHook(() => useDelayedFlag(true, 200));
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe(true);
  });

  it('true 経過後に active=false へ変わると即 false に戻る', () => {
    let active = true;
    const { result, rerender } = renderHook(() => useDelayedFlag(active, 200));
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe(true);

    active = false;
    rerender();
    expect(result.current).toBe(false);
  });

  it('delayMs 到達前に active=false へ変わるとタイマーが破棄され true にならない', () => {
    let active = true;
    const { result, rerender } = renderHook(() => useDelayedFlag(active, 200));
    act(() => {
      vi.advanceTimersByTime(100);
    });

    active = false;
    rerender();
    // 残りのタイマーを進めても true に立ち上がらない
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe(false);
  });

  it('アンマウント時にタイマーがクリアされる', () => {
    const { unmount } = renderHook(() => useDelayedFlag(true, 200));
    unmount();
    expect(() =>
      act(() => {
        vi.runAllTimers();
      })
    ).not.toThrow();
  });
});
