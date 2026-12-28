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

import { useUploadChecksum, getUploadChecksum } from './useUploadChecksum';

const LS_KEY = 'ta:upload:checksum';

beforeEach(() => localStorageMock.clear());

describe('getUploadChecksum', () => {
  it('localStorage 空なら true（既定 ON）', () => {
    expect(getUploadChecksum()).toBe(true);
  });

  it("'false' が保存されていれば false", () => {
    localStorageMock.setItem(LS_KEY, 'false');
    expect(getUploadChecksum()).toBe(false);
  });

  it("'true' が保存されていれば true", () => {
    localStorageMock.setItem(LS_KEY, 'true');
    expect(getUploadChecksum()).toBe(true);
  });
});

describe('useUploadChecksum', () => {
  it('localStorage 空なら初期値 true', () => {
    const { result } = renderHook(() => useUploadChecksum());
    expect(result.current.checksum).toBe(true);
  });

  it("保存済みの 'false' を初期値に使う", () => {
    localStorageMock.setItem(LS_KEY, 'false');
    const { result } = renderHook(() => useUploadChecksum());
    expect(result.current.checksum).toBe(false);
  });

  it('setChecksum で localStorage に保存し状態更新', () => {
    const { result } = renderHook(() => useUploadChecksum());
    act(() => result.current.setChecksum(false));
    expect(result.current.checksum).toBe(false);
    expect(localStorageMock.getItem(LS_KEY)).toBe('false');
    expect(getUploadChecksum()).toBe(false);
  });
});
