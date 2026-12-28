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

import { useColorPalette, applyColorPalette } from './useColorPalette';

const LS_KEY = 'ta:theme:palette';

beforeEach(() => {
  localStorageMock.clear();
  document.documentElement.classList.remove('mono');
});

describe('applyColorPalette', () => {
  it('省略時は保存値が accent なら mono を外す', () => {
    document.documentElement.classList.add('mono');
    applyColorPalette();
    expect(document.documentElement.classList.contains('mono')).toBe(false);
  });

  it('省略時は保存値が mono なら mono を付ける', () => {
    localStorageMock.setItem(LS_KEY, 'mono');
    applyColorPalette();
    expect(document.documentElement.classList.contains('mono')).toBe(true);
  });

  it('引数指定で mono を付ける', () => {
    applyColorPalette('mono');
    expect(document.documentElement.classList.contains('mono')).toBe(true);
  });

  it('引数指定で accent に戻すと mono が外れる', () => {
    document.documentElement.classList.add('mono');
    applyColorPalette('accent');
    expect(document.documentElement.classList.contains('mono')).toBe(false);
  });
});

describe('useColorPalette', () => {
  it('localStorage 空なら accent（既定）', () => {
    const { result } = renderHook(() => useColorPalette());
    expect(result.current.palette).toBe('accent');
  });

  it('保存済みの値を初期値に使う', () => {
    localStorageMock.setItem(LS_KEY, 'mono');
    const { result } = renderHook(() => useColorPalette());
    expect(result.current.palette).toBe('mono');
  });

  it('不正値は accent にフォールバック', () => {
    localStorageMock.setItem(LS_KEY, 'bogus');
    const { result } = renderHook(() => useColorPalette());
    expect(result.current.palette).toBe('accent');
  });

  it('setPalette で localStorage に保存し状態更新し mono クラスを付ける', () => {
    const { result } = renderHook(() => useColorPalette());
    act(() => result.current.setPalette('mono'));
    expect(result.current.palette).toBe('mono');
    expect(localStorageMock.getItem(LS_KEY)).toBe('mono');
    expect(document.documentElement.classList.contains('mono')).toBe(true);
  });

  it('accent に戻すと mono クラスが外れる', () => {
    const { result } = renderHook(() => useColorPalette());
    act(() => result.current.setPalette('mono'));
    act(() => result.current.setPalette('accent'));
    expect(result.current.palette).toBe('accent');
    expect(document.documentElement.classList.contains('mono')).toBe(false);
  });
});
