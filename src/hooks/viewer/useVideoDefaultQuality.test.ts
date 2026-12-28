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

import { useVideoDefaultQuality, shownQuality } from './useVideoDefaultQuality';

const LS_KEY = 'ta:video:quality';

beforeEach(() => localStorageMock.clear());

describe('useVideoDefaultQuality', () => {
  it('localStorage 空なら original', () => {
    const { result } = renderHook(() => useVideoDefaultQuality());
    expect(result.current.quality).toBe('original');
  });

  it('保存済みの値を初期値に使う', () => {
    localStorageMock.setItem(LS_KEY, '720p');
    const { result } = renderHook(() => useVideoDefaultQuality());
    expect(result.current.quality).toBe('720p');
  });

  it('不正値は original にフォールバック', () => {
    localStorageMock.setItem(LS_KEY, '4k');
    const { result } = renderHook(() => useVideoDefaultQuality());
    expect(result.current.quality).toBe('original');
  });

  it('setQuality で localStorage に保存し状態更新', () => {
    const { result } = renderHook(() => useVideoDefaultQuality());
    act(() => result.current.setQuality('480p'));
    expect(result.current.quality).toBe('480p');
    expect(localStorageMock.getItem(LS_KEY)).toBe('480p');
  });
});

describe('shownQuality', () => {
  it('一覧にある画質はそのまま', () => {
    expect(shownQuality('720p', ['original', '720p', '480p'])).toBe('720p');
  });
  it('一覧に無い画質（元の動画以上）は original と表示する（サーバーも original で再生する）', () => {
    expect(shownQuality('1080p', ['original', '720p', '480p'])).toBe('original');
  });
  it('一覧がまだ無い（記述子の読み込み前）ならそのまま', () => {
    expect(shownQuality('1080p', [])).toBe('1080p');
  });
});
