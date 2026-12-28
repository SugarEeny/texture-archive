import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoPauseOnModal, resetVideoPauseOnModalForTest } from './useVideoPauseOnModal';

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

const LS_KEY = 'ta:video:pauseOnModal';

describe('useVideoPauseOnModal', () => {
  beforeEach(() => {
    localStorageMock.clear();
    resetVideoPauseOnModalForTest();
  });

  it('未保存（キーなし）の既定は true（デフォルトON）', () => {
    const { result } = renderHook(() => useVideoPauseOnModal());
    expect(result.current.pauseOnModal).toBe(true);
  });

  it('localStorage に "false" があれば初期 pauseOnModal=false', () => {
    localStorageMock.setItem(LS_KEY, 'false');
    const { result } = renderHook(() => useVideoPauseOnModal());
    expect(result.current.pauseOnModal).toBe(false);
  });

  it('localStorage に "true" があれば初期 pauseOnModal=true', () => {
    localStorageMock.setItem(LS_KEY, 'true');
    const { result } = renderHook(() => useVideoPauseOnModal());
    expect(result.current.pauseOnModal).toBe(true);
  });

  it('setPauseOnModal(false) で localStorage に "false" が保存され pauseOnModal=false', () => {
    const { result } = renderHook(() => useVideoPauseOnModal());
    act(() => result.current.setPauseOnModal(false));
    expect(result.current.pauseOnModal).toBe(false);
    expect(localStorageMock.getItem(LS_KEY)).toBe('false');
  });

  it('setPauseOnModal(true) で localStorage に "true" が保存され pauseOnModal=true', () => {
    localStorageMock.setItem(LS_KEY, 'false');
    const { result } = renderHook(() => useVideoPauseOnModal());
    act(() => result.current.setPauseOnModal(true));
    expect(result.current.pauseOnModal).toBe(true);
    expect(localStorageMock.getItem(LS_KEY)).toBe('true');
  });

  it('別インスタンスで setPauseOnModal した変更が、既存の別インスタンスへも即時反映される（設定モーダルとビューアー本体の同期）', () => {
    // 設定モーダル側インスタンス
    const settingsInstance = renderHook(() => useVideoPauseOnModal());
    // ビューアー本体側インスタンス（同一タブ内・同じ動画表示中に別途マウントされている）
    const viewerInstance = renderHook(() => useVideoPauseOnModal());
    expect(viewerInstance.result.current.pauseOnModal).toBe(true);

    act(() => settingsInstance.result.current.setPauseOnModal(false));

    expect(viewerInstance.result.current.pauseOnModal).toBe(false);
  });

  it('初回レンダー以降の再レンダーでは localStorage.getItem を再読込しない（モジュールレベルキャッシュ）', () => {
    const getItemSpy = vi.spyOn(localStorageMock, 'getItem');
    try {
      const { rerender } = renderHook(() => useVideoPauseOnModal());
      const callsAfterFirstRender = getItemSpy.mock.calls.length;
      rerender();
      rerender();
      expect(getItemSpy.mock.calls.length).toBe(callsAfterFirstRender);
    } finally {
      getItemSpy.mockRestore();
    }
  });
});
