import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useClock } from './useClock';

describe('useClock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 6, 14, 12, 34, 20));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('enabled なら現在時刻を HH:mm で返す', () => {
    const { result } = renderHook(() => useClock(true));
    expect(result.current).toBe('12:34');
  });

  it('分が変わると更新される', () => {
    const { result } = renderHook(() => useClock(true));
    expect(result.current).toBe('12:34');

    // 分境界（12:35:00）まで進める
    act(() => {
      vi.advanceTimersByTime(40_000);
    });
    expect(result.current).toBe('12:35');

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current).toBe('12:36');
  });

  it('enabled=false なら空文字を返し、タイマーを張らない', () => {
    const { result } = renderHook(() => useClock(false));
    expect(result.current).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('アンマウントでタイマーを解除する', () => {
    const { unmount } = renderHook(() => useClock(true));
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
