import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { RECEIVED_PLANS_OPEN_KEY, useReceivedPlansOpen } from './useReceivedPlansOpen';

describe('useReceivedPlansOpen', () => {
  beforeEach(() => localStorage.clear());

  it('既定は開く', () => {
    const { result } = renderHook(() => useReceivedPlansOpen());
    expect(result.current.open).toBe(true);
  });

  it('保存された "false" なら畳んで始まる', () => {
    localStorage.setItem(RECEIVED_PLANS_OPEN_KEY, 'false');
    const { result } = renderHook(() => useReceivedPlansOpen());
    expect(result.current.open).toBe(false);
  });

  it('toggle で反転し、端末に保存される', () => {
    const { result } = renderHook(() => useReceivedPlansOpen());
    act(() => result.current.toggle());
    expect(result.current.open).toBe(false);
    expect(localStorage.getItem(RECEIVED_PLANS_OPEN_KEY)).toBe('false');
    act(() => result.current.toggle());
    expect(localStorage.getItem(RECEIVED_PLANS_OPEN_KEY)).toBe('true');
  });
});
