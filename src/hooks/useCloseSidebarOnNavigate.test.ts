import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useCloseSidebarOnNavigate } from './useCloseSidebarOnNavigate';

describe('useCloseSidebarOnNavigate', () => {
  it('narrow モードでマウント時に close を呼ぶ', () => {
    const close = vi.fn();
    renderHook(({ pathname }) => useCloseSidebarOnNavigate(pathname, true, close), {
      initialProps: { pathname: '/contents' }
    });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('narrow モードで pathname が変わると close を呼ぶ', () => {
    const close = vi.fn();
    const { rerender } = renderHook(
      ({ pathname }) => useCloseSidebarOnNavigate(pathname, true, close),
      { initialProps: { pathname: '/contents' } }
    );
    close.mockClear();

    rerender({ pathname: '/trash' });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('narrow モードでも同一 pathname の再レンダリングでは close を呼ばない', () => {
    const close = vi.fn();
    const { rerender } = renderHook(
      ({ pathname }) => useCloseSidebarOnNavigate(pathname, true, close),
      { initialProps: { pathname: '/contents' } }
    );
    close.mockClear();

    rerender({ pathname: '/contents' });
    expect(close).not.toHaveBeenCalled();
  });

  // カスタムビューの切り替えは /contents?view=… のクエリだけが変わる
  it('narrow モードでクエリだけが変わっても close を呼ぶ', () => {
    const close = vi.fn();
    const { rerender } = renderHook(
      ({ pathname }) => useCloseSidebarOnNavigate(pathname, true, close),
      { initialProps: { pathname: '/contents' } }
    );
    close.mockClear();

    rerender({ pathname: '/contents?view=view-1&ct=manga' });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('wide モードでは pathname が変わっても close を呼ばない', () => {
    const close = vi.fn();
    const { rerender } = renderHook(
      ({ pathname }) => useCloseSidebarOnNavigate(pathname, false, close),
      { initialProps: { pathname: '/contents' } }
    );

    rerender({ pathname: '/trash' });
    expect(close).not.toHaveBeenCalled();
  });
});
