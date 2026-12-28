// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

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

import { useUploadMode, getUploadMode } from './useUploadMode';

const LS_KEY = 'ta:upload:mode';

beforeEach(() => localStorageMock.clear());

describe('getUploadMode', () => {
  it('localStorage 空なら tus', () => {
    expect(getUploadMode()).toBe('tus');
  });

  it('保存済みの値を返す', () => {
    localStorageMock.setItem(LS_KEY, 'plain');
    expect(getUploadMode()).toBe('plain');
  });
});

describe('useUploadMode', () => {
  it('localStorage 空なら tus（既定・再開対応）', () => {
    const { result } = renderHook(() => useUploadMode());
    expect(result.current.mode).toBe('tus');
  });

  it('保存済みの値を初期値に使う', () => {
    localStorageMock.setItem(LS_KEY, 'plain');
    const { result } = renderHook(() => useUploadMode());
    expect(result.current.mode).toBe('plain');
  });

  it('不正値は tus にフォールバック', () => {
    localStorageMock.setItem(LS_KEY, 'bogus');
    const { result } = renderHook(() => useUploadMode());
    expect(result.current.mode).toBe('tus');
  });

  it('setMode で localStorage に保存し状態更新', () => {
    const { result } = renderHook(() => useUploadMode());
    act(() => result.current.setMode('plain'));
    expect(result.current.mode).toBe('plain');
    expect(localStorageMock.getItem(LS_KEY)).toBe('plain');
  });
});
