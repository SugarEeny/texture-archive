import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useImageGapLinked } from './useImageGapLinked';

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
    }
  };
};
const localStorageMock = makeLocalStorageMock();
vi.stubGlobal('localStorage', localStorageMock);

const LS_KEY = 'ta:viewer:imageGapLinked';

describe('useImageGapLinked', () => {
  beforeEach(() => {
    localStorageMock.clear();
  });

  it('既定は false', () => {
    const { result } = renderHook(() => useImageGapLinked());
    expect(result.current.linked).toBe(false);
  });

  it('setLinked(true) で localStorage に保存され linked=true', () => {
    const { result } = renderHook(() => useImageGapLinked());
    act(() => result.current.setLinked(true));
    expect(result.current.linked).toBe(true);
    expect(localStorageMock.getItem(LS_KEY)).toBe('true');
  });

  it('localStorage に "true" があれば初期 linked=true', () => {
    localStorageMock.setItem(LS_KEY, 'true');
    const { result } = renderHook(() => useImageGapLinked());
    expect(result.current.linked).toBe(true);
  });
});
