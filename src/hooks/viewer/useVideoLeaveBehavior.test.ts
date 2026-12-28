import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoLeaveBehavior, loadLeaveBehavior } from './useVideoLeaveBehavior';

const LS_KEY = 'ta:video:leaveBehavior';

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

describe('useVideoLeaveBehavior', () => {
  it('未設定なら既定値 stop を返す', () => {
    const { result } = renderHook(() => useVideoLeaveBehavior());
    expect(result.current.leaveBehavior).toBe('stop');
  });

  it("setLeaveBehavior('pip') で localStorage に保存され再 load でも pip になる", () => {
    const { result } = renderHook(() => useVideoLeaveBehavior());
    act(() => result.current.setLeaveBehavior('pip'));
    expect(result.current.leaveBehavior).toBe('pip');
    expect(localStorage.getItem(LS_KEY)).toBe('pip');
  });

  it("setLeaveBehavior('audio') で保存され再 load でも audio になる", () => {
    const { result } = renderHook(() => useVideoLeaveBehavior());
    act(() => result.current.setLeaveBehavior('audio'));
    expect(result.current.leaveBehavior).toBe('audio');
    expect(localStorage.getItem(LS_KEY)).toBe('audio');
    expect(loadLeaveBehavior()).toBe('audio');
  });

  it('localStorage に不正値が入っていれば既定値 stop にフォールバック', () => {
    localStorage.setItem(LS_KEY, 'invalid');
    const { result } = renderHook(() => useVideoLeaveBehavior());
    expect(result.current.leaveBehavior).toBe('stop');
  });
});

describe('loadLeaveBehavior', () => {
  it('未設定なら stop を返す', () => {
    expect(loadLeaveBehavior()).toBe('stop');
  });

  it('localStorage に pip が入っていれば pip を返す', () => {
    localStorage.setItem(LS_KEY, 'pip');
    expect(loadLeaveBehavior()).toBe('pip');
  });

  it('不正値なら stop を返す', () => {
    localStorage.setItem(LS_KEY, 'nonsense');
    expect(loadLeaveBehavior()).toBe('stop');
  });
});
