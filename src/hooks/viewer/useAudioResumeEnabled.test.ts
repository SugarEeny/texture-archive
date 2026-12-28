import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAudioResumeEnabled, resetAudioResumeEnabledForTest } from './useAudioResumeEnabled';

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

const LS_KEY = 'ta:audio:resumeEnabled';

describe('useAudioResumeEnabled', () => {
  beforeEach(() => {
    localStorageMock.clear();
    resetAudioResumeEnabledForTest();
  });

  it('未保存（キーなし）の既定は true（デフォルトON、既存の常時自動再開を維持）', () => {
    const { result } = renderHook(() => useAudioResumeEnabled());
    expect(result.current.resumeEnabled).toBe(true);
  });

  it('localStorage に "false" があれば初期 resumeEnabled=false', () => {
    localStorageMock.setItem(LS_KEY, 'false');
    const { result } = renderHook(() => useAudioResumeEnabled());
    expect(result.current.resumeEnabled).toBe(false);
  });

  it('localStorage に "true" があれば初期 resumeEnabled=true', () => {
    localStorageMock.setItem(LS_KEY, 'true');
    const { result } = renderHook(() => useAudioResumeEnabled());
    expect(result.current.resumeEnabled).toBe(true);
  });

  it('setResumeEnabled(false) で localStorage に "false" が保存され resumeEnabled=false', () => {
    const { result } = renderHook(() => useAudioResumeEnabled());
    act(() => result.current.setResumeEnabled(false));
    expect(result.current.resumeEnabled).toBe(false);
    expect(localStorageMock.getItem(LS_KEY)).toBe('false');
  });

  it('setResumeEnabled(true) で localStorage に "true" が保存され resumeEnabled=true', () => {
    localStorageMock.setItem(LS_KEY, 'false');
    const { result } = renderHook(() => useAudioResumeEnabled());
    act(() => result.current.setResumeEnabled(true));
    expect(result.current.resumeEnabled).toBe(true);
    expect(localStorageMock.getItem(LS_KEY)).toBe('true');
  });

  it('別インスタンスで setResumeEnabled した変更が、既存の別インスタンスへも即時反映される（設定ダイアログと再生キューの同期）', () => {
    const settingsInstance = renderHook(() => useAudioResumeEnabled());
    const queueOpsInstance = renderHook(() => useAudioResumeEnabled());
    expect(queueOpsInstance.result.current.resumeEnabled).toBe(true);

    act(() => settingsInstance.result.current.setResumeEnabled(false));

    expect(queueOpsInstance.result.current.resumeEnabled).toBe(false);
  });

  it('初回レンダー以降の再レンダーでは localStorage.getItem を再読込しない（モジュールレベルキャッシュ）', () => {
    const getItemSpy = vi.spyOn(localStorageMock, 'getItem');
    try {
      const { rerender } = renderHook(() => useAudioResumeEnabled());
      const callsAfterFirstRender = getItemSpy.mock.calls.length;
      rerender();
      rerender();
      expect(getItemSpy.mock.calls.length).toBe(callsAfterFirstRender);
    } finally {
      getItemSpy.mockRestore();
    }
  });
});
