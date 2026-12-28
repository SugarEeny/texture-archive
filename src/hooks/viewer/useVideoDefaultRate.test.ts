import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoDefaultRate, RATE_OPTIONS, loadDefaultRate } from './useVideoDefaultRate';

const LS_KEY = 'ta:video:rate';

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
const lsMock = makeLocalStorageMock();
vi.stubGlobal('localStorage', lsMock);

beforeEach(() => lsMock.clear());

describe('useVideoDefaultRate', () => {
  it('未設定なら既定値 1 を返す', () => {
    const { result } = renderHook(() => useVideoDefaultRate());
    expect(result.current.defaultRate).toBe(1);
  });

  it('setDefaultRate(1.5) で localStorage に保存され再 load でも 1.5 になる', () => {
    const { result } = renderHook(() => useVideoDefaultRate());
    act(() => result.current.setDefaultRate(1.5));
    expect(result.current.defaultRate).toBe(1.5);
    expect(localStorage.getItem(LS_KEY)).toBe('1.5');
  });

  it('localStorage に非プリセット値(1.3)が入っていれば既定値 1 にフォールバック', () => {
    localStorage.setItem(LS_KEY, '1.3');
    const { result } = renderHook(() => useVideoDefaultRate());
    expect(result.current.defaultRate).toBe(1);
  });

  it('localStorage に不正文字列(abc)が入っていれば既定値 1 にフォールバック', () => {
    localStorage.setItem(LS_KEY, 'abc');
    const { result } = renderHook(() => useVideoDefaultRate());
    expect(result.current.defaultRate).toBe(1);
  });

  it('RATE_OPTIONS は [0.5, 0.75, 1, 1.25, 1.5, 2] を含む', () => {
    expect([...RATE_OPTIONS]).toEqual([0.5, 0.75, 1, 1.25, 1.5, 2]);
  });
});

describe('loadDefaultRate', () => {
  it('未設定なら 1 を返す', () => {
    expect(loadDefaultRate()).toBe(1);
  });

  it('localStorage にプリセット値が入っていればその値を返す', () => {
    localStorage.setItem(LS_KEY, '0.75');
    expect(loadDefaultRate()).toBe(0.75);
  });

  it('プリセット外の値なら 1 を返す', () => {
    localStorage.setItem(LS_KEY, '3');
    expect(loadDefaultRate()).toBe(1);
  });
});
