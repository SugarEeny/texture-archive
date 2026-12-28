import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useCardMenuGuard } from './useCardMenuGuard';

describe('useCardMenuGuard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('初期状態では抑止しない', () => {
    const { result } = renderHook(() => useCardMenuGuard());
    expect(result.current.isSuppressed()).toBe(false);
  });

  it('メニューが開いている間は抑止する', () => {
    const { result } = renderHook(() => useCardMenuGuard());
    act(() => result.current.onOpenChange(true));
    expect(result.current.isSuppressed()).toBe(true);
  });

  it('閉じた直後は抑止し、一定時間経過後は抑止しない', () => {
    const { result } = renderHook(() => useCardMenuGuard());
    act(() => result.current.onOpenChange(true));
    act(() => result.current.onOpenChange(false));
    // 閉じた直後（長押し由来の click が来るタイミング）はまだ抑止
    expect(result.current.isSuppressed()).toBe(true);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.isSuppressed()).toBe(false);
  });
});
