import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { createRef } from 'react';
import { useContainerSize } from './useContainerSize';
import type { RefObject } from 'react';

function makeDiv(w: number, h: number): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { get: () => w, configurable: true });
  Object.defineProperty(el, 'clientHeight', { get: () => h, configurable: true });
  return el;
}

describe('useContainerSize', () => {
  it('ref.current が null のとき {w:0, h:0} を返す', () => {
    const ref = createRef<HTMLDivElement>();
    const { result } = renderHook(() => useContainerSize(ref));
    expect(result.current).toEqual({ w: 0, h: 0 });
  });

  it('初回マウント時に ref 要素の clientWidth/Height を計測する', () => {
    const el = makeDiv(800, 600);
    const ref = { current: el } as RefObject<HTMLDivElement>;
    const { result } = renderHook(() => useContainerSize(ref));
    expect(result.current).toEqual({ w: 800, h: 600 });
  });

  it('後からマウントされた要素（null→要素）を再レンダーで検出して再計測する', () => {
    // 縦スクロール→横切替で canvasRef.current が null→div になるケース
    const ref: { current: HTMLDivElement | null } = { current: null };
    const { result, rerender } = renderHook(() =>
      useContainerSize(ref as RefObject<HTMLDivElement>)
    );
    expect(result.current).toEqual({ w: 0, h: 0 });

    // 要素を後からセット（縦→横切替で ViewerCanvas がマウントされる）
    ref.current = makeDiv(1000, 700);
    act(() => {
      rerender();
    });

    expect(result.current).toEqual({ w: 1000, h: 700 });
  });

  it('観測要素が変わっていない場合は不要な再計測をしない（同一要素のまま再レンダー）', () => {
    const el = makeDiv(400, 300);
    const ref = { current: el } as RefObject<HTMLDivElement>;
    const { result, rerender } = renderHook(() => useContainerSize(ref));
    expect(result.current).toEqual({ w: 400, h: 300 });
    // 再レンダーしてもサイズが変わらないこと（ループしないこと）
    rerender();
    expect(result.current).toEqual({ w: 400, h: 300 });
  });

  it('remeasureKey が変わったとき同じ要素でも再計測する', () => {
    const el = makeDiv(400, 300);
    let key: boolean = false;
    const ref = { current: el } as RefObject<HTMLDivElement>;
    const { result, rerender } = renderHook(() => useContainerSize(ref, key));
    expect(result.current).toEqual({ w: 400, h: 300 });

    // 要素のサイズが変わった（CSS 回転でコンテナ幅が入れ替わるケース）
    Object.defineProperty(el, 'clientWidth', { get: () => 844, configurable: true });
    Object.defineProperty(el, 'clientHeight', { get: () => 390, configurable: true });

    // キー変更なし → 再計測しない
    act(() => {
      rerender();
    });
    expect(result.current).toEqual({ w: 400, h: 300 });

    // キー変更あり → 再計測する
    key = true;
    act(() => {
      rerender();
    });
    expect(result.current).toEqual({ w: 844, h: 390 });
  });

  describe('回転後のレイアウト遅延確定に対する settle 再計測', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('orientationchange 直後にレイアウトが未確定でも、遅れて確定した最終寸法を settle 計測で捉える', () => {
      vi.useFakeTimers();
      const el = makeDiv(400, 300);
      const ref = { current: el } as RefObject<HTMLDivElement>;
      const { result } = renderHook(() => useContainerSize(ref));
      expect(result.current).toEqual({ w: 400, h: 300 });

      window.dispatchEvent(new Event('orientationchange'));
      // 直後（0ms）はまだ旧レイアウトのまま
      act(() => {
        vi.advanceTimersByTime(0);
      });
      expect(result.current).toEqual({ w: 400, h: 300 });

      // レイアウト（--app-height 反映等）が遅れて確定
      Object.defineProperty(el, 'clientWidth', { get: () => 844, configurable: true });
      Object.defineProperty(el, 'clientHeight', { get: () => 390, configurable: true });

      act(() => {
        vi.advanceTimersByTime(120);
      });
      expect(result.current).toEqual({ w: 844, h: 390 });
    });

    it('window.resize イベントでも settle 再計測が行われる', () => {
      vi.useFakeTimers();
      const el = makeDiv(400, 300);
      const ref = { current: el } as RefObject<HTMLDivElement>;
      const { result } = renderHook(() => useContainerSize(ref));

      Object.defineProperty(el, 'clientWidth', { get: () => 500, configurable: true });
      Object.defineProperty(el, 'clientHeight', { get: () => 350, configurable: true });
      window.dispatchEvent(new Event('resize'));

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(result.current).toEqual({ w: 500, h: 350 });
    });
  });
});
