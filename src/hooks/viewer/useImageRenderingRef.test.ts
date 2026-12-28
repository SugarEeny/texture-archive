import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useImageRenderingRef } from './useImageRenderingRef';

/** 実描画幅と配信画素幅を差し替えた img を作る（jsdom はレイアウトしないので rect が 0 になる） */
function makeImg(cssWidth: number, naturalWidth: number): HTMLImageElement {
  const img = document.createElement('img');
  Object.defineProperty(img, 'naturalWidth', { value: naturalWidth, configurable: true });
  Object.defineProperty(img, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({ width: cssWidth, height: 0 }) as DOMRect
  });
  return img;
}

/** 実際に observe されたコールバックを掴むための ResizeObserver スタブ（setup.ts の no-op を置き換える） */
function stubResizeObserver() {
  const disconnect = vi.fn();
  const observe = vi.fn();
  let callback: (() => void) | null = null;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        callback = cb;
      }
      observe = observe;
      unobserve = vi.fn();
      disconnect = disconnect;
    }
  );
  return { disconnect, observe, fire: () => callback?.() };
}

beforeEach(() => {
  Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useImageRenderingRef', () => {
  it('要素を受け取った時点で image-rendering を書き込む', () => {
    stubResizeObserver();
    const { result } = renderHook(() => useImageRenderingRef('pixelated'));
    // 1024px の画像を 1024 CSS px で描き dpr=2 → 物理 2 倍拡大
    const img = makeImg(1024, 1024);
    result.current(img);
    expect(img.style.imageRendering).toBe('pixelated');
  });

  it('等倍表示なら pixelated を当てない', () => {
    stubResizeObserver();
    const { result } = renderHook(() => useImageRenderingRef('pixelated'));
    // 2048px の画像を 1024 CSS px で描き dpr=2 → 物理等倍
    const img = makeImg(1024, 2048);
    result.current(img);
    expect(img.style.imageRendering).toBe('auto');
  });

  // ページ送りは同じ img の src だけを差し替えるため box が変わらず ResizeObserver が発火しない。
  // 新しい画像の naturalWidth はデコード完了まで確定しないので load を必ず購読する
  it('load を受けて測り直す（src 差し替えで倍率が変わるため）', () => {
    stubResizeObserver();
    const { result } = renderHook(() => useImageRenderingRef('pixelated'));
    const img = makeImg(1024, 2048); // 物理等倍 → auto
    result.current(img);
    expect(img.style.imageRendering).toBe('auto');

    // より小さい画像に差し替わった = 引き伸ばされる
    Object.defineProperty(img, 'naturalWidth', { value: 512, configurable: true });
    img.dispatchEvent(new Event('load'));
    expect(img.style.imageRendering).toBe('pixelated');
  });

  it('ResizeObserver の通知でも測り直す（fit / 回転 / コンテナ変化）', () => {
    const ro = stubResizeObserver();
    const { result } = renderHook(() => useImageRenderingRef('pixelated'));
    const img = makeImg(1024, 2048);
    result.current(img);
    expect(img.style.imageRendering).toBe('auto');

    let width = 1024;
    Object.defineProperty(img, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ width, height: 0 }) as DOMRect
    });
    width = 4096;
    ro.fire();
    expect(img.style.imageRendering).toBe('pixelated');
  });

  it('滑らかを選んでいる間は拡大していても auto のまま', () => {
    stubResizeObserver();
    const { result } = renderHook(() => useImageRenderingRef('auto'));
    const img = makeImg(4096, 512);
    result.current(img);
    expect(img.style.imageRendering).toBe('auto');
  });

  it('cleanup で購読を解除し、書き込んだスタイルを戻す', () => {
    const ro = stubResizeObserver();
    const { result } = renderHook(() => useImageRenderingRef('pixelated'));
    const img = makeImg(1024, 512);
    const cleanup = result.current(img);
    expect(img.style.imageRendering).toBe('pixelated');

    cleanup?.();
    expect(ro.disconnect).toHaveBeenCalled();
    expect(img.style.imageRendering).toBe('');
    // 解除後の load では書き戻さない
    img.dispatchEvent(new Event('load'));
    expect(img.style.imageRendering).toBe('');
  });

  it('要素が null のときは何もしない（アンマウント時に呼ばれる）', () => {
    stubResizeObserver();
    const { result } = renderHook(() => useImageRenderingRef('pixelated'));
    expect(() => result.current(null)).not.toThrow();
  });

  // 同じ callback を複数の img に配る（見開き2枚 / 縦読みの可視ページぶん）。
  // 要素ごとに独立して測り、独立して cleanup できること
  it('同じ callback を複数の要素へ渡してもそれぞれ独立して効く', () => {
    stubResizeObserver();
    const { result } = renderHook(() => useImageRenderingRef('pixelated'));
    const zoomed = makeImg(1024, 512);
    const equal = makeImg(1024, 2048);
    result.current(zoomed);
    result.current(equal);
    expect(zoomed.style.imageRendering).toBe('pixelated');
    expect(equal.style.imageRendering).toBe('auto');
  });

  it('モードが変わると callback の参照が変わる（React が付け替えて再適用できる）', () => {
    stubResizeObserver();
    const { result, rerender } = renderHook(
      ({ mode }: { mode: 'auto' | 'pixelated' }) => useImageRenderingRef(mode),
      { initialProps: { mode: 'auto' as 'auto' | 'pixelated' } }
    );
    const first = result.current;
    rerender({ mode: 'pixelated' });
    expect(result.current).not.toBe(first);
  });
});
