import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';
import { getReloadBlockReason, resetReloadGuardForTest } from '../utils/reloadGuard';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useBlocker: vi.fn() };
});

import { useBlocker } from 'react-router-dom';
const mockUseBlocker = vi.mocked(useBlocker);

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(MemoryRouter, { initialEntries: ['/contents/add/purchase'] }, children);

function makeBlocker(state: 'blocked' | 'unblocked' | 'proceeding', destPath = '/contents') {
  const proceed = vi.fn();
  const reset = vi.fn();
  if (state === 'blocked') {
    return { state, location: { pathname: destPath } as Location, proceed, reset };
  }
  return { state, proceed, reset };
}

describe('useUnsavedChangesGuard', () => {
  beforeEach(() => {
    mockUseBlocker.mockReturnValue(
      makeBlocker('unblocked') as unknown as ReturnType<typeof useBlocker>
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('isBlocked=false のとき初期状態は false', () => {
    const { result } = renderHook(
      () => useUnsavedChangesGuard({ isDirty: false, collectCarryover: vi.fn() }),
      { wrapper }
    );
    expect(result.current.isBlocked).toBe(false);
  });

  it('blocker が blocked 状態のとき isBlocked=true', () => {
    mockUseBlocker.mockReturnValue(
      makeBlocker('blocked', '/contents') as unknown as ReturnType<typeof useBlocker>
    );
    const { result } = renderHook(
      () => useUnsavedChangesGuard({ isDirty: true, collectCarryover: vi.fn() }),
      { wrapper }
    );
    expect(result.current.isBlocked).toBe(true);
  });

  it('移動先が /contents/add/* のとき destinationKind=add-page', () => {
    mockUseBlocker.mockReturnValue(
      makeBlocker('blocked', '/contents/add/subscription') as unknown as ReturnType<
        typeof useBlocker
      >
    );
    const { result } = renderHook(
      () => useUnsavedChangesGuard({ isDirty: true, collectCarryover: vi.fn() }),
      { wrapper }
    );
    expect(result.current.destinationKind).toBe('add-page');
  });

  it('移動先が /contents のとき destinationKind=other', () => {
    mockUseBlocker.mockReturnValue(
      makeBlocker('blocked', '/contents') as unknown as ReturnType<typeof useBlocker>
    );
    const { result } = renderHook(
      () => useUnsavedChangesGuard({ isDirty: true, collectCarryover: vi.fn() }),
      { wrapper }
    );
    expect(result.current.destinationKind).toBe('other');
  });

  it('disableCarryover=true のとき追加ページへの遷移でも destinationKind=other', () => {
    mockUseBlocker.mockReturnValue(
      makeBlocker('blocked', '/contents/add/subscription') as unknown as ReturnType<
        typeof useBlocker
      >
    );
    const { result } = renderHook(
      () =>
        useUnsavedChangesGuard({
          isDirty: true,
          collectCarryover: vi.fn(),
          disableCarryover: true
        }),
      { wrapper }
    );
    expect(result.current.destinationKind).toBe('other');
  });

  it('proceed() を呼ぶと blocker.proceed が実行される', () => {
    const blockerMock = makeBlocker('blocked', '/contents');
    mockUseBlocker.mockReturnValue(blockerMock as unknown as ReturnType<typeof useBlocker>);
    const { result } = renderHook(
      () => useUnsavedChangesGuard({ isDirty: true, collectCarryover: vi.fn() }),
      { wrapper }
    );
    act(() => {
      result.current.proceed();
    });
    expect(blockerMock.proceed).toHaveBeenCalledOnce();
  });

  it('cancel() を呼ぶと blocker.reset が実行される', () => {
    const blockerMock = makeBlocker('blocked', '/contents');
    mockUseBlocker.mockReturnValue(blockerMock as unknown as ReturnType<typeof useBlocker>);
    const { result } = renderHook(
      () => useUnsavedChangesGuard({ isDirty: true, collectCarryover: vi.fn() }),
      { wrapper }
    );
    act(() => {
      result.current.cancel();
    });
    expect(blockerMock.reset).toHaveBeenCalledOnce();
  });

  it('proceedWithCarryover() を呼ぶと collectCarryover と blocker.proceed が実行される', () => {
    const blockerMock = makeBlocker('blocked', '/contents/add/subscription');
    mockUseBlocker.mockReturnValue(blockerMock as unknown as ReturnType<typeof useBlocker>);
    const collectCarryover = vi.fn().mockReturnValue({});
    const { result } = renderHook(
      () => useUnsavedChangesGuard({ isDirty: true, collectCarryover }),
      { wrapper }
    );
    act(() => {
      result.current.proceedWithCarryover();
    });
    expect(collectCarryover).toHaveBeenCalledOnce();
    expect(blockerMock.proceed).toHaveBeenCalledOnce();
  });

  it('isDirty=true のとき beforeunload イベントリスナーが登録される', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    renderHook(() => useUnsavedChangesGuard({ isDirty: true, collectCarryover: vi.fn() }), {
      wrapper
    });
    const calls = addSpy.mock.calls.filter(([event]) => event === 'beforeunload');
    expect(calls.length).toBeGreaterThan(0);
  });

  it('isDirty=true のとき beforeunload ハンドラが e.preventDefault を呼ぶ', () => {
    let capturedHandler: unknown = null;
    vi.spyOn(window, 'addEventListener').mockImplementation((event, handler) => {
      if (event === 'beforeunload') capturedHandler = handler;
    });
    renderHook(() => useUnsavedChangesGuard({ isDirty: true, collectCarryover: vi.fn() }), {
      wrapper
    });
    const mockEvent = { preventDefault: vi.fn() } as unknown as Event;
    if (capturedHandler) (capturedHandler as (e: Event) => void)(mockEvent);
    expect(mockEvent.preventDefault).toHaveBeenCalled();
  });

  it('isDirty=false のとき beforeunload ハンドラは e.preventDefault を呼ばない', () => {
    let capturedHandler: unknown = null;
    vi.spyOn(window, 'addEventListener').mockImplementation((event, handler) => {
      if (event === 'beforeunload') capturedHandler = handler;
    });
    renderHook(() => useUnsavedChangesGuard({ isDirty: false, collectCarryover: vi.fn() }), {
      wrapper
    });
    const mockEvent = { preventDefault: vi.fn() } as unknown as Event;
    if (capturedHandler) (capturedHandler as (e: Event) => void)(mockEvent);
    expect(mockEvent.preventDefault).not.toHaveBeenCalled();
  });

  // iOS Safari / PWA は beforeunload の確認を出さないので、引っ張って更新はこの登録を見て止める
  describe('再読み込みを止める理由の登録', () => {
    beforeEach(() => resetReloadGuardForTest());

    it('isDirty=true の間は unsaved を登録し、アンマウントで外す', () => {
      const { unmount } = renderHook(
        () => useUnsavedChangesGuard({ isDirty: true, collectCarryover: vi.fn() }),
        { wrapper }
      );
      expect(getReloadBlockReason()).toBe('unsaved');
      unmount();
      expect(getReloadBlockReason()).toBeNull();
    });

    it('isDirty=false なら止めない・true に変われば止める', () => {
      const { rerender } = renderHook(
        ({ isDirty }) => useUnsavedChangesGuard({ isDirty, collectCarryover: vi.fn() }),
        { wrapper, initialProps: { isDirty: false } }
      );
      expect(getReloadBlockReason()).toBeNull();
      rerender({ isDirty: true });
      expect(getReloadBlockReason()).toBe('unsaved');
    });
  });
});
