import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { useViewerKeyboard } from './useViewerKeyboard';
import type { ViewerState, ViewerAction } from './useViewerState';
import type { ViewerZoomMode } from '../../types/viewer';

type Dispatch = (action: ViewerAction) => void;

function makeState(overrides: Partial<ViewerState> = {}): ViewerState {
  return {
    pageNumber: 5,
    totalPages: 10,
    direction: 'ltr',
    layout: 'single',
    pageMode: 'paged',
    isFullscreen: false,
    enterEdge: 'top',
    ...overrides
  };
}

describe('useViewerKeyboard', () => {
  let dispatch: Dispatch;
  let onClose: () => void;
  let onToggleFullscreen: () => void;

  beforeEach(() => {
    dispatch = vi.fn() as unknown as Dispatch;
    onClose = vi.fn();
    onToggleFullscreen = vi.fn();
  });

  it('ArrowRight → NEXT (ltr)', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('ArrowLeft → PREV (ltr)', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'PREV' });
  });

  it('Space → NEXT', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    fireEvent.keyDown(document, { key: ' ' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('PageDown → NEXT', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    fireEvent.keyDown(document, { key: 'PageDown' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('PageUp → PREV', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    fireEvent.keyDown(document, { key: 'PageUp' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'PREV' });
  });

  it('Home → GOTO page 1', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    fireEvent.keyDown(document, { key: 'Home' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'GOTO', page: 1 });
  });

  it('End → GOTO totalPages', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    fireEvent.keyDown(document, { key: 'End' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'GOTO', page: 10 });
  });

  it('f → onToggleFullscreen を呼ぶ', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose, onToggleFullscreen));
    fireEvent.keyDown(document, { key: 'f' });
    expect(onToggleFullscreen).toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('onToggleFullscreen なしで f を押しても例外を投げない', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    expect(() => fireEvent.keyDown(document, { key: 'f' })).not.toThrow();
  });

  it('Escape → onClose で閉じる', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('RTL: ArrowRight → PREV', () => {
    renderHook(() => useViewerKeyboard(makeState({ direction: 'rtl' }), dispatch, onClose));
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'PREV' });
  });

  it('RTL: ArrowLeft → NEXT', () => {
    renderHook(() => useViewerKeyboard(makeState({ direction: 'rtl' }), dispatch, onClose));
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('アンマウント後はイベントが発火しない', () => {
    const { unmount } = renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    unmount();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('isComposing 中は無視する', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    fireEvent.keyDown(document, { key: 'ArrowRight', isComposing: true });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('isModalOpen=true のとき ArrowRight が dispatch を呼ばない', () => {
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, 'fit', undefined, false, true)
    );
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('isModalOpen=true のとき ArrowLeft が dispatch を呼ばない', () => {
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, 'fit', undefined, false, true)
    );
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('isModalOpen=true のとき Space が dispatch を呼ばない', () => {
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, 'fit', undefined, false, true)
    );
    fireEvent.keyDown(document, { key: ' ' });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('isModalOpen=true のとき Escape が onClose を呼ばない', () => {
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, 'fit', undefined, false, true)
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('isModalOpen=false のとき ArrowRight は通常通り NEXT を呼ぶ（後方互換）', () => {
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, 'fit', undefined, false, false)
    );
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });
});

describe('useViewerKeyboard - fit-width モード', () => {
  let dispatch: (a: ViewerAction) => void;
  let onClose: () => void;

  function makeScrollEl(
    opts: { scrollTop?: number; scrollHeight?: number; clientHeight?: number } = {}
  ) {
    const el = document.createElement('div');
    Object.defineProperty(el, 'scrollTop', { writable: true, value: opts.scrollTop ?? 0 });
    Object.defineProperty(el, 'scrollHeight', { get: () => opts.scrollHeight ?? 1200 });
    Object.defineProperty(el, 'clientHeight', { get: () => opts.clientHeight ?? 600 });
    el.scrollBy = vi.fn();
    return el;
  }

  function setup(scrollTop: number, scrollHeight: number, mode: ViewerZoomMode = 'fit-width') {
    const el = makeScrollEl({ scrollTop, scrollHeight, clientHeight: 600 });
    const containerRef = { current: el };
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, mode, containerRef)
    );
    return el;
  }

  beforeEach(() => {
    dispatch = vi.fn();
    onClose = vi.fn();
  });

  it('Space: スクロール余地あり → scrollBy を呼ぶ（NEXT しない）', () => {
    const el = setup(0, 1200);
    fireEvent.keyDown(document, { key: ' ' });
    expect(el.scrollBy).toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('Space: 最下端 → NEXT', () => {
    setup(600, 1200);
    fireEvent.keyDown(document, { key: ' ' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('PageUp: 最上端 → PREV', () => {
    setup(0, 1200);
    fireEvent.keyDown(document, { key: 'PageUp' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'PREV' });
  });

  it('PageUp: 中間 → scrollBy を呼ぶ（PREV しない）', () => {
    const el = setup(300, 1200);
    fireEvent.keyDown(document, { key: 'PageUp' });
    expect(el.scrollBy).toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalledWith({ type: 'PREV' });
  });

  it('fit モードではページ送り通常動作', () => {
    const el = makeScrollEl({ scrollTop: 0, scrollHeight: 1200, clientHeight: 600 });
    el.scrollBy = vi.fn();
    const containerRef = { current: el };
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, 'fit', containerRef)
    );
    fireEvent.keyDown(document, { key: ' ' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
    expect(el.scrollBy).not.toHaveBeenCalled();
  });

  it('fit-width + 最下端 + scrollNavDisabled=true → NEXT を呼ばない', () => {
    const el = makeScrollEl({ scrollTop: 600, scrollHeight: 1200, clientHeight: 600 });
    const containerRef = { current: el };
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, 'fit-width', containerRef, true)
    );
    fireEvent.keyDown(document, { key: ' ' });
    expect(dispatch).not.toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('fit + scrollNavDisabled=true → cooldown 無視して Space で NEXT を呼ぶ', () => {
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, 'fit', undefined, true)
    );
    fireEvent.keyDown(document, { key: ' ' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('dot + 中間 + Space → scrollBy（NEXT しない）', () => {
    const el = makeScrollEl({ scrollTop: 300, scrollHeight: 1200, clientHeight: 600 });
    const containerRef = { current: el };
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, 'dot', containerRef)
    );
    fireEvent.keyDown(document, { key: ' ' });
    expect(el.scrollBy).toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('dot + 最下端 + Space → NEXT', () => {
    const el = makeScrollEl({ scrollTop: 600, scrollHeight: 1200, clientHeight: 600 });
    const containerRef = { current: el };
    renderHook(() =>
      useViewerKeyboard(makeState(), dispatch, onClose, undefined, 'dot', containerRef)
    );
    fireEvent.keyDown(document, { key: ' ' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });
});

describe('useViewerKeyboard - ttb+scroll（連続スクロール）モード', () => {
  let dispatch: Dispatch;
  let onClose: () => void;
  let onReachEnd: () => void;
  let onCloseNextUp: () => void;
  let snapToPage: (page: number) => void;
  let snapToPageRef: { current: ((page: number) => void) | null };
  let snapBy: (delta: number) => void;
  let snapByRef: { current: ((delta: number) => void) | null };

  beforeEach(() => {
    dispatch = vi.fn() as unknown as Dispatch;
    onClose = vi.fn();
    onReachEnd = vi.fn();
    onCloseNextUp = vi.fn();
    const snapFn = vi.fn();
    snapToPage = snapFn;
    snapToPageRef = { current: snapFn };
    const snapByFn = vi.fn();
    snapBy = snapByFn;
    snapByRef = { current: snapByFn };
  });

  function setup(opts: { nextUpOpen?: boolean; pageNumber?: number } = {}) {
    const { nextUpOpen = false, pageNumber = 5 } = opts;
    renderHook(() =>
      useViewerKeyboard(
        makeState({ direction: 'ttb', pageMode: 'scroll', pageNumber }),
        dispatch,
        onClose,
        undefined,
        'fit',
        undefined,
        false,
        false,
        snapToPageRef,
        onReachEnd,
        snapByRef,
        nextUpOpen,
        onCloseNextUp
      )
    );
  }

  it('ArrowDown → snapBy(+1) を呼ぶ（live scrollTop 基準）', () => {
    setup();
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(snapBy).toHaveBeenCalledWith(1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('ArrowUp → snapBy(-1) を呼ぶ', () => {
    setup();
    fireEvent.keyDown(document, { key: 'ArrowUp' });
    expect(snapBy).toHaveBeenCalledWith(-1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('Space → snapBy(+1) を呼ぶ', () => {
    setup();
    fireEvent.keyDown(document, { key: ' ' });
    expect(snapBy).toHaveBeenCalledWith(1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('PageDown → snapBy(+1) を呼ぶ', () => {
    setup();
    fireEvent.keyDown(document, { key: 'PageDown' });
    expect(snapBy).toHaveBeenCalledWith(1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('PageUp → snapBy(-1) を呼ぶ', () => {
    setup();
    fireEvent.keyDown(document, { key: 'PageUp' });
    expect(snapBy).toHaveBeenCalledWith(-1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('Home → snapToPage(1) を呼ぶ', () => {
    setup();
    fireEvent.keyDown(document, { key: 'Home' });
    expect(snapToPage).toHaveBeenCalledWith(1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('End → snapToPage(totalPages) を呼ぶ', () => {
    setup();
    fireEvent.keyDown(document, { key: 'End' });
    expect(snapToPage).toHaveBeenCalledWith(10);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('ArrowRight → 何も呼ばない（無効化）', () => {
    setup();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(dispatch).not.toHaveBeenCalled();
    expect(snapToPage).not.toHaveBeenCalled();
  });

  it('ArrowLeft → 何も呼ばない（無効化）', () => {
    setup();
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(dispatch).not.toHaveBeenCalled();
    expect(snapToPage).not.toHaveBeenCalled();
  });

  it('Escape → onClose を呼ぶ（維持）', () => {
    setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('f → onToggleFullscreen を呼ぶ（維持）', () => {
    const onToggleFullscreen = vi.fn();
    renderHook(() =>
      useViewerKeyboard(
        makeState({ direction: 'ttb', pageMode: 'scroll' }),
        dispatch,
        onClose,
        onToggleFullscreen,
        'fit',
        undefined,
        false,
        false,
        snapToPageRef
      )
    );
    fireEvent.keyDown(document, { key: 'f' });
    expect(onToggleFullscreen).toHaveBeenCalled();
  });

  // --- pageNumber >= totalPages で onReachEnd トリガー ---
  it('pageNumber>=totalPages: ArrowDown → onReachEnd を呼ぶ / snapBy を呼ばない', () => {
    setup({ pageNumber: 10 }); // totalPages=10
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(onReachEnd).toHaveBeenCalled();
    expect(snapBy).not.toHaveBeenCalled();
  });

  it('pageNumber>=totalPages: Space → onReachEnd を呼ぶ / snapBy を呼ばない', () => {
    setup({ pageNumber: 10 });
    fireEvent.keyDown(document, { key: ' ' });
    expect(onReachEnd).toHaveBeenCalled();
    expect(snapBy).not.toHaveBeenCalled();
  });

  it('pageNumber>=totalPages: End → onReachEnd を呼ぶ / snapToPage を呼ばない', () => {
    setup({ pageNumber: 10 });
    fireEvent.keyDown(document, { key: 'End' });
    expect(onReachEnd).toHaveBeenCalled();
    expect(snapToPage).not.toHaveBeenCalled();
  });

  // --- nextUpOpen=true ---
  it('nextUpOpen=true: ArrowDown → snapBy も onReachEnd も呼ばない（送り無効）', () => {
    setup({ nextUpOpen: true });
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(snapBy).not.toHaveBeenCalled();
    expect(onReachEnd).not.toHaveBeenCalled();
  });

  it('nextUpOpen=true: ArrowUp → onCloseNextUp を呼ぶ / snapBy を呼ばない', () => {
    setup({ nextUpOpen: true });
    fireEvent.keyDown(document, { key: 'ArrowUp' });
    expect(onCloseNextUp).toHaveBeenCalled();
    expect(snapBy).not.toHaveBeenCalled();
  });

  it('nextUpOpen=true: Home → onCloseNextUp + snapToPage(1) を呼ぶ', () => {
    setup({ nextUpOpen: true });
    fireEvent.keyDown(document, { key: 'Home' });
    expect(onCloseNextUp).toHaveBeenCalled();
    expect(snapToPage).toHaveBeenCalledWith(1);
  });
});

describe('useViewerKeyboard - ttb+paged（縦ページ送り）モード', () => {
  let dispatch: Dispatch;
  let onClose: () => void;

  beforeEach(() => {
    dispatch = vi.fn() as unknown as Dispatch;
    onClose = vi.fn();
  });

  function setup(opts: { pageNumber?: number } = {}) {
    const { pageNumber = 5 } = opts;
    renderHook(() =>
      useViewerKeyboard(
        makeState({ direction: 'ttb', pageMode: 'paged', pageNumber }),
        dispatch,
        onClose
      )
    );
  }

  it('ArrowDown → NEXT', () => {
    setup();
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('ArrowUp → PREV', () => {
    setup();
    fireEvent.keyDown(document, { key: 'ArrowUp' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'PREV' });
  });

  it('Space → NEXT', () => {
    setup();
    fireEvent.keyDown(document, { key: ' ' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('PageDown → NEXT', () => {
    setup();
    fireEvent.keyDown(document, { key: 'PageDown' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'NEXT' });
  });

  it('PageUp → PREV', () => {
    setup();
    fireEvent.keyDown(document, { key: 'PageUp' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'PREV' });
  });

  it('Home → GOTO 1', () => {
    setup();
    fireEvent.keyDown(document, { key: 'Home' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'GOTO', page: 1 });
  });

  it('End → GOTO totalPages', () => {
    setup();
    fireEvent.keyDown(document, { key: 'End' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'GOTO', page: 10 });
  });

  it('Escape → onClose を呼ぶ', () => {
    setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('ダイアログの中で押した Esc / → では閉じず、ページも送らない', () => {
    renderHook(() => useViewerKeyboard(makeState(), dispatch, onClose));
    document.body.innerHTML = '<div role="dialog"><button id="b">x</button></div>';
    const button = document.getElementById('b')!;
    fireEvent.keyDown(button, { key: 'Escape' });
    fireEvent.keyDown(button, { key: 'ArrowRight' });
    document.body.innerHTML = '';
    expect(onClose).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });
});
