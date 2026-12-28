import { act, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTextOverflow } from './useTextOverflow';

function makeEl(scrollWidth: number, clientWidth: number): HTMLElement {
  const el = document.createElement('span');
  Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scrollWidth });
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: clientWidth });
  return el;
}

describe('useTextOverflow', () => {
  afterEach(() => vi.restoreAllMocks());

  it('はみ出していれば overflowing と距離を返す', () => {
    const el = makeEl(300, 100);
    const { result } = renderHook(() => useTextOverflow({ current: el }, 'a'));
    expect(result.current).toEqual({ overflowing: true, distance: 200, scrollWidth: 300 });
  });

  it('収まっていれば overflowing=false・距離 0', () => {
    const el = makeEl(100, 100);
    const { result } = renderHook(() => useTextOverflow({ current: el }, 'a'));
    expect(result.current.overflowing).toBe(false);
    expect(result.current.distance).toBe(0);
  });

  it('text が変わると測り直す', () => {
    const el = makeEl(100, 100);
    const { result, rerender } = renderHook(({ t }) => useTextOverflow({ current: el }, t), {
      initialProps: { t: 'a' }
    });
    expect(result.current.overflowing).toBe(false);
    Object.defineProperty(el, 'scrollWidth', { configurable: true, value: 250 });
    rerender({ t: 'bbbb' });
    expect(result.current).toEqual({ overflowing: true, distance: 150, scrollWidth: 250 });
  });

  it('ResizeObserver の通知で測り直し、アンマウントで disconnect', () => {
    let cb: () => void = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(fn: () => void) {
          cb = fn;
        }
        observe() {}
        unobserve() {}
        disconnect = disconnect;
      }
    );
    const el = makeEl(100, 100);
    const { result, unmount } = renderHook(() => useTextOverflow({ current: el }, 'a'));
    expect(result.current.overflowing).toBe(false);
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: 40 });
    act(() => cb());
    expect(result.current).toEqual({ overflowing: true, distance: 60, scrollWidth: 100 });
    unmount();
    expect(disconnect).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('ref が空でも落ちない', () => {
    render(<div />);
    const { result } = renderHook(() => useTextOverflow({ current: null }, 'a'));
    expect(result.current.overflowing).toBe(false);
  });
});
