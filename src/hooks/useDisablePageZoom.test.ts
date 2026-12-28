import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useDisablePageZoom } from './useDisablePageZoom';

describe('useDisablePageZoom', () => {
  it('mount 時に viewport meta が user-scalable=no に切り替わる', () => {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'viewport');
    meta.setAttribute('content', 'width=device-width, initial-scale=1.0');
    document.head.appendChild(meta);

    const { unmount } = renderHook(() => useDisablePageZoom());

    expect(meta.getAttribute('content')).toContain('user-scalable=no');
    expect(meta.getAttribute('content')).toContain('maximum-scale=1.0');

    unmount();

    expect(meta.getAttribute('content')).toBe('width=device-width, initial-scale=1.0');

    document.head.removeChild(meta);
  });

  it('mount 時の書換後 content に viewport-fit=cover が保持される', () => {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'viewport');
    meta.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
    document.head.appendChild(meta);

    const { unmount } = renderHook(() => useDisablePageZoom());

    expect(meta.getAttribute('content')).toContain('viewport-fit=cover');
    expect(meta.getAttribute('content')).toContain('user-scalable=no');

    unmount();
    document.head.removeChild(meta);
  });

  it('meta タグがない場合も例外を投げない', () => {
    expect(() => {
      const { unmount } = renderHook(() => useDisablePageZoom());
      unmount();
    }).not.toThrow();
  });
});
