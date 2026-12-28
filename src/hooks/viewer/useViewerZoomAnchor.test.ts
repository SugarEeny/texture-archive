import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useViewerZoomAnchor } from './useViewerZoomAnchor';

function makeEl(scrollLeft = 0, scrollTop = 0) {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollLeft', { writable: true, value: scrollLeft });
  Object.defineProperty(el, 'scrollTop', { writable: true, value: scrollTop });
  return el;
}

describe('useViewerZoomAnchor', () => {
  it('captureAnchor なし: modeScale 変化でも scroll 不変', () => {
    const el = makeEl(200, 100);
    const elRef = { current: el };
    let scale = 1.0;
    const { rerender } = renderHook(() => useViewerZoomAnchor(elRef, scale, 'auto'));
    scale = 2.0;
    rerender();
    expect(el.scrollLeft).toBe(200);
    expect(el.scrollTop).toBe(100);
  });

  it('captureAnchor 後に modeScale が変わると scroll を補正する', () => {
    const el = makeEl(200, 100);
    const elRef = { current: el };
    let scale = 1.0;
    const { result, rerender } = renderHook(() => useViewerZoomAnchor(elRef, scale, 'auto'));
    act(() => result.current.captureAnchor({ x: 400, y: 300 }));
    scale = 2.0;
    rerender();
    // scrollNew.x = (200 + 400) * (2/1) - 400 = 800
    // scrollNew.y = (100 + 300) * (2/1) - 300 = 500
    expect(el.scrollLeft).toBe(800);
    expect(el.scrollTop).toBe(500);
  });

  it('containerOverflow=hidden のときは scroll を補正しない', () => {
    const el = makeEl(200, 100);
    const elRef = { current: el };
    let scale = 1.0;
    const { result, rerender } = renderHook(() => useViewerZoomAnchor(elRef, scale, 'hidden'));
    act(() => result.current.captureAnchor({ x: 400, y: 300 }));
    scale = 2.0;
    rerender();
    expect(el.scrollLeft).toBe(200);
    expect(el.scrollTop).toBe(100);
  });

  it('1回目の補正後、2回目の modeScale 変化では補正しない', () => {
    const el = makeEl(200, 100);
    const elRef = { current: el };
    let scale = 1.0;
    const { result, rerender } = renderHook(() => useViewerZoomAnchor(elRef, scale, 'auto'));
    act(() => result.current.captureAnchor({ x: 400, y: 300 }));
    scale = 2.0;
    rerender();
    // first change: el.scrollLeft=800, el.scrollTop=500
    scale = 3.0;
    rerender();
    // pendingRef is cleared → no change
    expect(el.scrollLeft).toBe(800);
    expect(el.scrollTop).toBe(500);
  });

  it('縮小時も正しく補正する', () => {
    const el = makeEl(400, 200);
    const elRef = { current: el };
    let scale = 2.0;
    const { result, rerender } = renderHook(() => useViewerZoomAnchor(elRef, scale, 'auto'));
    act(() => result.current.captureAnchor({ x: 200, y: 100 }));
    scale = 1.0;
    rerender();
    // scrollNew.x = (400 + 200) * (1/2) - 200 = 100
    // scrollNew.y = (200 + 100) * (1/2) - 100 = 50
    expect(el.scrollLeft).toBe(100);
    expect(el.scrollTop).toBe(50);
  });
});
