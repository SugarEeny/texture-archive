// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// jsdom の localStorage はメソッドが不完全なため、テスト用に完全な実装を注入する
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
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (i: number) => Object.keys(store)[i] ?? null
  };
};
const localStorageMock = makeLocalStorageMock();
vi.stubGlobal('localStorage', localStorageMock);

import { usePageQualityMode } from './usePageQualityMode';

const LS_KEY = 'ta:viewer:pageQuality';

beforeEach(() => {
  localStorageMock.clear();
  vi.restoreAllMocks();
});

describe('usePageQualityMode', () => {
  it('localStorage 空 + viewport 1024 → mode=auto, resolved=original', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1024);
    const { result } = renderHook(() => usePageQualityMode());
    expect(result.current.mode).toBe('auto');
    expect(result.current.resolved).toBe('original');
  });

  it('localStorage 空 + viewport 500 → mode=auto, resolved=light', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(500);
    const { result } = renderHook(() => usePageQualityMode());
    expect(result.current.mode).toBe('auto');
    expect(result.current.resolved).toBe('light');
  });

  it('localStorage に "light" あり → mode=light, resolved=light', () => {
    localStorageMock.setItem(LS_KEY, 'light');
    const { result } = renderHook(() => usePageQualityMode());
    expect(result.current.mode).toBe('light');
    expect(result.current.resolved).toBe('light');
  });

  it('localStorage に "original" あり → mode=original, resolved=original', () => {
    localStorageMock.setItem(LS_KEY, 'original');
    const { result } = renderHook(() => usePageQualityMode());
    expect(result.current.mode).toBe('original');
    expect(result.current.resolved).toBe('original');
  });

  it('setMode("light") で localStorage に保存され resolved=light になる', () => {
    const { result } = renderHook(() => usePageQualityMode());
    act(() => result.current.setMode('light'));
    expect(result.current.mode).toBe('light');
    expect(result.current.resolved).toBe('light');
    expect(localStorageMock.getItem(LS_KEY)).toBe('light');
  });

  it('setMode("auto") で viewport を再判定して resolved を更新する', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(400);
    localStorageMock.setItem(LS_KEY, 'original');
    const { result } = renderHook(() => usePageQualityMode());
    act(() => result.current.setMode('auto'));
    expect(result.current.mode).toBe('auto');
    expect(result.current.resolved).toBe('light');
  });

  // 旧値の後方互換マッピング
  it('旧値 "low" → light にマッピング', () => {
    localStorageMock.setItem(LS_KEY, 'low');
    const { result } = renderHook(() => usePageQualityMode());
    expect(result.current.mode).toBe('light');
    expect(result.current.resolved).toBe('light');
  });

  it('旧値 "medium" → light にマッピング', () => {
    localStorageMock.setItem(LS_KEY, 'medium');
    const { result } = renderHook(() => usePageQualityMode());
    expect(result.current.mode).toBe('light');
    expect(result.current.resolved).toBe('light');
  });

  it('旧値 "high" → original にマッピング', () => {
    localStorageMock.setItem(LS_KEY, 'high');
    const { result } = renderHook(() => usePageQualityMode());
    expect(result.current.mode).toBe('original');
    expect(result.current.resolved).toBe('original');
  });
});
