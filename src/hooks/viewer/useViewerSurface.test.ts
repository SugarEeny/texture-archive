import { describe, it, expect, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useViewerSurface } from './useViewerSurface';

describe('useViewerSurface', () => {
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, writable: true });
  });

  it('innerWidth < 1024 のとき sp を返す', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, writable: true });
    const { result } = renderHook(() => useViewerSurface());
    expect(result.current).toBe('sp');
  });

  it('innerWidth === 1024 のとき pc を返す', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, writable: true });
    const { result } = renderHook(() => useViewerSurface());
    expect(result.current).toBe('pc');
  });

  it('innerWidth > 1024 のとき pc を返す', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true });
    const { result } = renderHook(() => useViewerSurface());
    expect(result.current).toBe('pc');
  });

  it('マウント後に innerWidth が変わっても surface は変わらない（リサイズ不変）', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true });
    const { result, rerender } = renderHook(() => useViewerSurface());
    expect(result.current).toBe('pc');

    // innerWidth を変更してから rerender してもマウント時の値が維持される
    Object.defineProperty(window, 'innerWidth', { value: 390, writable: true });
    rerender();
    expect(result.current).toBe('pc');
  });
});
