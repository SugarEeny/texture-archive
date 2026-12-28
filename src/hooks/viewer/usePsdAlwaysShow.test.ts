import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePsdAlwaysShow, resetPsdAlwaysShowForTest } from './usePsdAlwaysShow';

const makeLocalStorageMock = () => {
  let store: Record<string, string> = {};
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      store = {};
    }
  };
};
const localStorageMock = makeLocalStorageMock();
vi.stubGlobal('localStorage', localStorageMock);

const LS_KEY = 'ta:viewer:psdAlwaysShow';

describe('usePsdAlwaysShow', () => {
  beforeEach(() => {
    localStorageMock.clear();
    resetPsdAlwaysShowForTest();
  });

  it('未保存（キーなし）の既定は false（オフ）', () => {
    const { result } = renderHook(() => usePsdAlwaysShow());
    expect(result.current.alwaysShow).toBe(false);
  });

  it('localStorage に "true" があれば初期 alwaysShow=true', () => {
    localStorageMock.setItem(LS_KEY, 'true');
    const { result } = renderHook(() => usePsdAlwaysShow());
    expect(result.current.alwaysShow).toBe(true);
  });

  it('localStorage に "false" があれば初期 alwaysShow=false', () => {
    localStorageMock.setItem(LS_KEY, 'false');
    const { result } = renderHook(() => usePsdAlwaysShow());
    expect(result.current.alwaysShow).toBe(false);
  });

  it('setAlwaysShow(true) で localStorage に "true" が保存され alwaysShow=true', () => {
    const { result } = renderHook(() => usePsdAlwaysShow());
    act(() => result.current.setAlwaysShow(true));
    expect(result.current.alwaysShow).toBe(true);
    expect(localStorageMock.getItem(LS_KEY)).toBe('true');
  });

  it('setAlwaysShow(false) で localStorage に "false" が保存され alwaysShow=false', () => {
    localStorageMock.setItem(LS_KEY, 'true');
    const { result } = renderHook(() => usePsdAlwaysShow());
    act(() => result.current.setAlwaysShow(false));
    expect(result.current.alwaysShow).toBe(false);
    expect(localStorageMock.getItem(LS_KEY)).toBe('false');
  });

  it('別インスタンスで setAlwaysShow した変更が、既存の別インスタンスへも即時反映される（設定画面とビューアーの同期）', () => {
    const settingsInstance = renderHook(() => usePsdAlwaysShow());
    const viewerInstance = renderHook(() => usePsdAlwaysShow());
    expect(viewerInstance.result.current.alwaysShow).toBe(false);

    act(() => settingsInstance.result.current.setAlwaysShow(true));

    expect(viewerInstance.result.current.alwaysShow).toBe(true);
  });

  it('初回レンダー以降の再レンダーでは localStorage.getItem を再読込しない（モジュールレベルキャッシュ）', () => {
    const getItemSpy = vi.spyOn(localStorageMock, 'getItem');
    try {
      const { rerender } = renderHook(() => usePsdAlwaysShow());
      const callsAfterFirstRender = getItemSpy.mock.calls.length;
      rerender();
      rerender();
      expect(getItemSpy.mock.calls.length).toBe(callsAfterFirstRender);
    } finally {
      getItemSpy.mockRestore();
    }
  });
});
