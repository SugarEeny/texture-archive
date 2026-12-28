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

import { useDocumentPageAnimationPref } from './useDocumentPageAnimationPref';

const LS_KEY = 'ta:viewer:document:pageAnimation';

beforeEach(() => {
  localStorageMock.clear();
  vi.restoreAllMocks();
});

describe('useDocumentPageAnimationPref', () => {
  it('localStorage 空なら既定 ON（true）', () => {
    const { result } = renderHook(() => useDocumentPageAnimationPref());
    expect(result.current.enabled).toBe(true);
  });

  it('localStorage に "0" があれば OFF（false）', () => {
    localStorageMock.setItem(LS_KEY, '0');
    const { result } = renderHook(() => useDocumentPageAnimationPref());
    expect(result.current.enabled).toBe(false);
  });

  it('localStorage に "1" があれば ON（true）', () => {
    localStorageMock.setItem(LS_KEY, '1');
    const { result } = renderHook(() => useDocumentPageAnimationPref());
    expect(result.current.enabled).toBe(true);
  });

  it('setEnabled(false) で "0" を保存し state も false になる', () => {
    const { result } = renderHook(() => useDocumentPageAnimationPref());
    act(() => result.current.setEnabled(false));
    expect(result.current.enabled).toBe(false);
    expect(localStorageMock.getItem(LS_KEY)).toBe('0');
  });

  it('setEnabled(true) で "1" を保存し state も true になる', () => {
    localStorageMock.setItem(LS_KEY, '0');
    const { result } = renderHook(() => useDocumentPageAnimationPref());
    expect(result.current.enabled).toBe(false);
    act(() => result.current.setEnabled(true));
    expect(result.current.enabled).toBe(true);
    expect(localStorageMock.getItem(LS_KEY)).toBe('1');
  });
});
