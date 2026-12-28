import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  closeRowSwipe,
  getOpenRowSwipeId,
  openRowSwipe,
  resetRowSwipeStoreForTest,
  subscribeRowSwipe,
  useIsRowSwipeOpen
} from './rowSwipeOpenStore';

beforeEach(() => {
  resetRowSwipeStoreForTest();
});

describe('rowSwipeOpenStore', () => {
  it('開いている行は高々 1 つ（次を開くと前は閉じる）', () => {
    openRowSwipe('a');
    expect(getOpenRowSwipeId()).toBe('a');
    openRowSwipe('b');
    expect(getOpenRowSwipeId()).toBe('b');
  });

  it('closeRowSwipe は自分の id の時だけ閉じる', () => {
    openRowSwipe('a');
    closeRowSwipe('b');
    expect(getOpenRowSwipeId()).toBe('a');
    closeRowSwipe('a');
    expect(getOpenRowSwipeId()).toBeNull();
  });

  it('同じ値への open / 何も開いていない時の close は通知しない', () => {
    const l = vi.fn();
    const unsub = subscribeRowSwipe(l);
    openRowSwipe('a');
    openRowSwipe('a');
    expect(l).toHaveBeenCalledTimes(1);
    closeRowSwipe('x');
    expect(l).toHaveBeenCalledTimes(1);
    closeRowSwipe('a');
    closeRowSwipe('a');
    expect(l).toHaveBeenCalledTimes(2);
    unsub();
    openRowSwipe('b');
    expect(l).toHaveBeenCalledTimes(2);
  });

  it('useIsRowSwipeOpen は開閉する行だけ再描画する', () => {
    let renderA = 0;
    let renderB = 0;
    const a = renderHook(() => {
      renderA++;
      return useIsRowSwipeOpen('a');
    });
    const b = renderHook(() => {
      renderB++;
      return useIsRowSwipeOpen('b');
    });
    const baseB = renderB;
    act(() => openRowSwipe('a'));
    expect(a.result.current).toBe(true);
    expect(b.result.current).toBe(false);
    expect(renderB).toBe(baseB);
    act(() => openRowSwipe('b'));
    expect(a.result.current).toBe(false);
    expect(b.result.current).toBe(true);
    expect(renderA).toBeGreaterThan(0);
  });

  it('reset で閉じた状態へ戻る', () => {
    openRowSwipe('a');
    resetRowSwipeStoreForTest();
    expect(getOpenRowSwipeId()).toBeNull();
  });
});
