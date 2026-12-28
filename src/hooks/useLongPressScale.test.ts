import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useLongPressScale } from './useLongPressScale';

type PE = React.PointerEvent<HTMLElement>;
const evt = (opts: { pointerType?: string; clientX?: number; clientY?: number } = {}) =>
  ({ pointerType: 'touch', clientX: 0, clientY: 0, ...opts }) as unknown as PE;

describe('useLongPressScale', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('初期状態では active=false / style=undefined', () => {
    const { result } = renderHook(() => useLongPressScale());
    expect(result.current.active).toBe(false);
    expect(result.current.style).toBeUndefined();
  });

  it('touch 長押しで START_DELAY 経過後に active=true となり拡大 style を返す', () => {
    const { result } = renderHook(() => useLongPressScale());
    act(() => result.current.pointerHandlers.onPointerDown(evt({ clientX: 40, clientY: 60 })));
    // 押した直後はまだ非拡大
    expect(result.current.active).toBe(false);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current.active).toBe(true);
    expect(result.current.style?.transform).toBe('scale(1.05)');
    expect((result.current.style as Record<string, string> | undefined)?.['--lp-dur']).toBe(
      '500ms'
    );
  });

  it('mouse では拡大しない', () => {
    const { result } = renderHook(() => useLongPressScale());
    act(() => result.current.pointerHandlers.onPointerDown(evt({ pointerType: 'mouse' })));
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current.active).toBe(false);
  });

  it('START_DELAY 前に指を離すと拡大しない', () => {
    const { result } = renderHook(() => useLongPressScale());
    act(() => result.current.pointerHandlers.onPointerDown(evt({ clientX: 10, clientY: 10 })));
    act(() => result.current.pointerHandlers.onPointerUp());
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current.active).toBe(false);
  });

  it('閾値を超える移動でキャンセルする（スクロール）', () => {
    const { result } = renderHook(() => useLongPressScale());
    act(() => result.current.pointerHandlers.onPointerDown(evt({ clientX: 0, clientY: 0 })));
    act(() => result.current.pointerHandlers.onPointerMove(evt({ clientX: 0, clientY: 40 })));
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current.active).toBe(false);
  });

  it('拡大後に hide() で解除する', () => {
    const { result } = renderHook(() => useLongPressScale());
    act(() => result.current.pointerHandlers.onPointerDown(evt({ clientX: 5, clientY: 5 })));
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current.active).toBe(true);
    act(() => result.current.hide());
    expect(result.current.active).toBe(false);
    expect(result.current.style).toBeUndefined();
  });
});
