import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useHeaderViewSlide } from './useHeaderViewSlide';

describe('useHeaderViewSlide', () => {
  it('go は向きと slideKey を更新して処理を呼ぶ', () => {
    const { result } = renderHook(() => useHeaderViewSlide());
    expect(result.current.slideKey).toBe(0);
    let called = 0;
    act(() => result.current.go('prev', () => called++));
    expect(called).toBe(1);
    expect(result.current.slideKey).toBe(1);
    expect(result.current.direction).toBe('prev');
    act(() => result.current.go('next', () => called++));
    expect(result.current.slideKey).toBe(2);
    expect(result.current.direction).toBe('next');
  });
});
