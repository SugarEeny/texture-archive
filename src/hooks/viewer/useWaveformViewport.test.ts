import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWaveformViewport } from './useWaveformViewport';

describe('useWaveformViewport', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  });
  afterEach(() => vi.useRealTimers());

  it('初期は全体を表示する', () => {
    const { result } = renderHook(() => useWaveformViewport(100));
    expect(result.current.view).toEqual({ startSec: 0, spanSec: 100 });
  });

  it('1 フレームに複数回更新しても反映は 1 回で、全部の更新が積まれる', () => {
    const { result } = renderHook(() => useWaveformViewport(100, { startSec: 0, spanSec: 10 }));
    act(() => {
      result.current.panBy(1);
      result.current.panBy(2);
      result.current.panBy(3);
    });
    expect(result.current.view.startSec).toBe(0);
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    expect(result.current.view.startSec).toBe(6);
  });

  it('区間に合わせる / 全体 / 中央へ / スライダー', () => {
    const { result } = renderHook(() => useWaveformViewport(100));
    act(() => result.current.showRange(40, 50));
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    expect(result.current.view.spanSec).toBeCloseTo(13);
    act(() => result.current.centerOn(10));
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    expect(result.current.view.startSec).toBeCloseTo(3.5);
    act(() => result.current.setSlider(0));
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    expect(result.current.view).toEqual({ startSec: 0, spanSec: 100 });
    act(() => result.current.showAll());
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    expect(result.current.view.spanSec).toBe(100);
  });

  it('ボタンのズームは中央を保つ', () => {
    const { result } = renderHook(() => useWaveformViewport(100, { startSec: 20, spanSec: 20 }));
    act(() => result.current.zoomCenter(2));
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    expect(result.current.view.spanSec).toBe(10);
    expect(result.current.view.startSec).toBeCloseTo(25);
  });
});
