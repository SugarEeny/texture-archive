import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useViewerWheel } from './useViewerWheel';
import type { ViewerAction } from './useViewerState';
import type { ViewerZoomMode } from '../../types/viewer';

function makeEl(opts: { scrollTop?: number; scrollHeight?: number; clientHeight?: number } = {}) {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollTop', { writable: true, value: opts.scrollTop ?? 0 });
  Object.defineProperty(el, 'scrollHeight', { get: () => opts.scrollHeight ?? 600 });
  Object.defineProperty(el, 'clientHeight', { get: () => opts.clientHeight ?? 600 });
  return el;
}

function wheel(el: HTMLElement, opts: Partial<WheelEventInit> = {}) {
  const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...opts });
  el.dispatchEvent(e);
  return e;
}

describe('useViewerWheel - fit モード（既存動作）', () => {
  let dispatch: (a: ViewerAction) => void;
  let zoomIn: () => void;
  let zoomOut: () => void;
  let panBy: (dx: number, dy: number) => void;

  beforeEach(() => {
    dispatch = vi.fn();
    zoomIn = vi.fn();
    zoomOut = vi.fn();
    panBy = vi.fn();
  });

  it('Ctrl+ホイール下 → zoomOut', () => {
    const el = makeEl();
    const elRef = { current: el };
    renderHook(() => useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'fit'));
    wheel(el, { deltaY: 120, ctrlKey: true });
    expect(zoomOut).toHaveBeenCalled();
  });

  it('通常ホイール下 → NEXT', () => {
    const el = makeEl();
    const elRef = { current: el };
    renderHook(() => useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'fit'));
    wheel(el, { deltaY: 120 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('通常ホイール上 → PREV', () => {
    const el = makeEl();
    const elRef = { current: el };
    renderHook(() => useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'fit'));
    wheel(el, { deltaY: -120 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'PREV' });
  });
});

describe('useViewerWheel - fit-width モード', () => {
  let dispatch: (a: ViewerAction) => void;
  let zoomIn: () => void;
  let zoomOut: () => void;
  let panBy: (dx: number, dy: number) => void;

  beforeEach(() => {
    dispatch = vi.fn();
    zoomIn = vi.fn();
    zoomOut = vi.fn();
    panBy = vi.fn();
  });

  function setup(
    scrollTop: number,
    scrollHeight: number,
    clientHeight: number,
    mode: ViewerZoomMode = 'fit-width'
  ) {
    const el = makeEl({ scrollTop, scrollHeight, clientHeight });
    const elRef = { current: el };
    renderHook(() => useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, mode));
    return el;
  }

  it('スクロール余地あり(下) → NEXT を呼ばない', () => {
    const el = setup(0, 1200, 600);
    wheel(el, { deltaY: 120 });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('最下端(scrollTop=600) → ホイール下で NEXT', () => {
    const el = setup(600, 1200, 600);
    wheel(el, { deltaY: 120 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('最上端(scrollTop=0) → ホイール上で PREV', () => {
    const el = setup(0, 1200, 600);
    wheel(el, { deltaY: -120 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'PREV' });
  });

  it('中間(scrollTop=300) → ホイール上で PREV しない', () => {
    const el = setup(300, 1200, 600);
    wheel(el, { deltaY: -120 });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('scrollHeight === clientHeight → ホイール下で即 NEXT', () => {
    // コンテンツが画面より短い（スクロール不要）→ 最下端扱いで即 NEXT
    const el = setup(0, 600, 600);
    wheel(el, { deltaY: 120 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });
});

describe('useViewerWheel - scrollNavDisabled (cooldown)', () => {
  let dispatch: (a: ViewerAction) => void;
  let zoomIn: () => void;
  let zoomOut: () => void;
  let panBy: (dx: number, dy: number) => void;

  beforeEach(() => {
    dispatch = vi.fn();
    zoomIn = vi.fn();
    zoomOut = vi.fn();
    panBy = vi.fn();
  });

  it('fit-width + 最下端 + scrollNavDisabled=true → NEXT を呼ばない', () => {
    const el = makeEl({ scrollTop: 600, scrollHeight: 1200, clientHeight: 600 });
    const elRef = { current: el };
    renderHook(() => useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'fit-width', true));
    wheel(el, { deltaY: 120 });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('fit + scrollNavDisabled=true → cooldown 無視して NEXT を呼ぶ', () => {
    const el = makeEl();
    const elRef = { current: el };
    renderHook(() => useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'fit', true));
    wheel(el, { deltaY: 120 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('dot + 中間位置 → dispatch なし（ネイティブスクロールに任せる）', () => {
    const el = makeEl({ scrollTop: 300, scrollHeight: 1200, clientHeight: 600 });
    const elRef = { current: el };
    renderHook(() => useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'dot'));
    wheel(el, { deltaY: 120 });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('dot + 最下端 → NEXT', () => {
    const el = makeEl({ scrollTop: 600, scrollHeight: 1200, clientHeight: 600 });
    const elRef = { current: el };
    renderHook(() => useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'dot'));
    wheel(el, { deltaY: 120 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });
});

describe('useViewerWheel - vertical スクロールモード', () => {
  let dispatch: (a: ViewerAction) => void;
  let zoomIn: () => void;
  let zoomOut: () => void;
  let panBy: (dx: number, dy: number) => void;

  beforeEach(() => {
    dispatch = vi.fn();
    zoomIn = vi.fn();
    zoomOut = vi.fn();
    panBy = vi.fn();
  });

  it('通常ホイール下 → dispatch しない（ネイティブスクロールに委譲）', () => {
    const el = makeEl();
    const elRef = { current: el };
    renderHook(() =>
      useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'fit', false, true)
    );
    wheel(el, { deltaY: 120 });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('通常ホイール上 → dispatch しない', () => {
    const el = makeEl();
    const elRef = { current: el };
    renderHook(() =>
      useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'fit', false, true)
    );
    wheel(el, { deltaY: -120 });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('Ctrl+ホイール下 → zoomOut（ズームは維持）', () => {
    const el = makeEl();
    const elRef = { current: el };
    renderHook(() =>
      useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'fit', false, true)
    );
    wheel(el, { deltaY: 120, ctrlKey: true });
    expect(zoomOut).toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('Ctrl+ホイール上 → zoomIn（ズームは維持）', () => {
    const el = makeEl();
    const elRef = { current: el };
    renderHook(() =>
      useViewerWheel(elRef, dispatch, zoomIn, zoomOut, 1, panBy, 'fit', false, true)
    );
    wheel(el, { deltaY: -120, ctrlKey: true });
    expect(zoomIn).toHaveBeenCalled();
  });
});
