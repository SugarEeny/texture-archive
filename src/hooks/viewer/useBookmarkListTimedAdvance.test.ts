import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useBookmarkListTimedAdvance } from './useBookmarkListTimedAdvance';
import type { AdvanceRule } from '../../utils/bookmarkListPlayback';

type P = { rule: AdvanceRule | null; active: boolean; stepKey?: number };

describe('useBookmarkListTimedAdvance', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = (p: P) => {
    const onAdvance = vi.fn();
    const hook = renderHook((props: P) => useBookmarkListTimedAdvance({ ...props, onAdvance }), {
      initialProps: p
    });
    return { onAdvance, ...hook };
  };

  it('ms 後に 1 回送る', () => {
    const { onAdvance } = setup({ rule: { type: 'timer', ms: 3000 }, active: true });
    act(() => void vi.advanceTimersByTime(2999));
    expect(onAdvance).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it('timer 以外・active でないときは張らない', () => {
    const a = setup({ rule: { type: 'manual' }, active: true });
    const b = setup({ rule: { type: 'timer', ms: 100 }, active: false });
    act(() => void vi.advanceTimersByTime(10_000));
    expect(a.onAdvance).not.toHaveBeenCalled();
    expect(b.onAdvance).not.toHaveBeenCalled();
  });

  it('手順が変わったら数え直す', () => {
    const rule: AdvanceRule = { type: 'timer', ms: 3000 };
    const { onAdvance, rerender } = setup({ rule, active: true, stepKey: 1 });
    act(() => void vi.advanceTimersByTime(2000));
    rerender({ rule, active: true, stepKey: 2 });
    act(() => void vi.advanceTimersByTime(2000));
    expect(onAdvance).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1000));
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it('アンマウントで止まる', () => {
    const { onAdvance, unmount } = setup({ rule: { type: 'timer', ms: 100 }, active: true });
    unmount();
    act(() => void vi.advanceTimersByTime(1000));
    expect(onAdvance).not.toHaveBeenCalled();
  });
});
