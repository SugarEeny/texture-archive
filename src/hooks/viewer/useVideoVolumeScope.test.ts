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
vi.stubGlobal('sessionStorage', {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  clear: () => {}
});

import { useVideoVolumeScope } from './useVideoVolumeScope';
import { SCOPE_KEY } from './videoVolumeStore';

beforeEach(() => localStorageMock.clear());

describe('useVideoVolumeScope', () => {
  it('未設定なら session を返す', () => {
    const { result } = renderHook(() => useVideoVolumeScope());
    expect(result.current.scope).toBe('session');
  });

  it('保存済み値を初期値にする', () => {
    localStorageMock.setItem(SCOPE_KEY, 'local');
    const { result } = renderHook(() => useVideoVolumeScope());
    expect(result.current.scope).toBe('local');
  });

  it('setScope で localStorage に保存し状態更新', () => {
    const { result } = renderHook(() => useVideoVolumeScope());
    act(() => result.current.setScope('memory'));
    expect(result.current.scope).toBe('memory');
    expect(localStorageMock.getItem(SCOPE_KEY)).toBe('memory');
  });
});
