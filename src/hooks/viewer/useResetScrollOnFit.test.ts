import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useResetScrollOnFit } from './useResetScrollOnFit';

function makeEl(scrollLeft = 0, scrollTop = 0) {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollLeft', { writable: true, value: scrollLeft });
  Object.defineProperty(el, 'scrollTop', { writable: true, value: scrollTop });
  return el;
}

describe('useResetScrollOnFit', () => {
  it('custom → fit に切り替わると scrollLeft/scrollTop が 0 になる', () => {
    const el = makeEl(300, 200);
    const elRef = { current: el };
    let mode = 'custom' as 'fit' | 'fit-width' | 'dot' | 'custom';
    const { rerender } = renderHook(() => useResetScrollOnFit(elRef, mode));
    expect(el.scrollLeft).toBe(300); // まだ custom → 変化なし
    mode = 'fit';
    rerender();
    expect(el.scrollLeft).toBe(0);
    expect(el.scrollTop).toBe(0);
  });

  it('dot → fit に切り替わると scrollLeft/scrollTop が 0 になる', () => {
    const el = makeEl(100, 50);
    const elRef = { current: el };
    let mode = 'dot' as 'fit' | 'fit-width' | 'dot' | 'custom';
    const { rerender } = renderHook(() => useResetScrollOnFit(elRef, mode));
    mode = 'fit';
    rerender();
    expect(el.scrollLeft).toBe(0);
    expect(el.scrollTop).toBe(0);
  });

  it('fit → custom など fit 以外への遷移では scroll を変更しない', () => {
    const el = makeEl(0, 0);
    const elRef = { current: el };
    let mode = 'fit' as 'fit' | 'fit-width' | 'dot' | 'custom';
    const { rerender } = renderHook(() => useResetScrollOnFit(elRef, mode));
    // custom に切り替えてから scroll を変える
    mode = 'custom';
    rerender();
    el.scrollLeft = 150;
    el.scrollTop = 80;
    // fit-width に切り替え（fit 以外）
    mode = 'fit-width';
    rerender();
    expect(el.scrollLeft).toBe(150);
    expect(el.scrollTop).toBe(80);
  });

  it('初期マウント時から fit なら scroll=0 のまま（冪等）', () => {
    const el = makeEl(0, 0);
    const elRef = { current: el };
    const { rerender } = renderHook(() => useResetScrollOnFit(elRef, 'fit'));
    rerender();
    expect(el.scrollLeft).toBe(0);
    expect(el.scrollTop).toBe(0);
  });

  it('el が null のときはエラーなく no-op', () => {
    const elRef = { current: null } as { current: HTMLElement | null };
    let mode = 'custom' as 'fit' | 'fit-width' | 'dot' | 'custom';
    const { rerender } = renderHook(() => useResetScrollOnFit(elRef, mode));
    mode = 'fit';
    expect(() => rerender()).not.toThrow();
  });
});
