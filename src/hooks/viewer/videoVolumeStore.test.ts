// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

const makeStorageMock = () => {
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

const localStorageMock = makeStorageMock();
const sessionStorageMock = makeStorageMock();
vi.stubGlobal('localStorage', localStorageMock);
vi.stubGlobal('sessionStorage', sessionStorageMock);

import { readScope, writeScope, loadVolume, saveVolume, SCOPE_KEY } from './videoVolumeStore';

beforeEach(() => {
  localStorageMock.clear();
  sessionStorageMock.clear();
});

describe('readScope', () => {
  it('未設定なら session を返す', () => {
    expect(readScope()).toBe('session');
  });

  it('保存済みの値を返す', () => {
    localStorageMock.setItem(SCOPE_KEY, 'local');
    expect(readScope()).toBe('local');
  });

  it('不正値なら session にフォールバック', () => {
    localStorageMock.setItem(SCOPE_KEY, 'invalid');
    expect(readScope()).toBe('session');
  });
});

describe('writeScope', () => {
  it('localStorage に scope を保存する', () => {
    writeScope('local');
    expect(localStorageMock.getItem(SCOPE_KEY)).toBe('local');
  });
});

describe('loadVolume', () => {
  it('未設定なら既定値 {volume:1, muted:false}', () => {
    expect(loadVolume()).toEqual({ volume: 1, muted: false });
  });

  it('session スコープ: sessionStorage から読む', () => {
    writeScope('session');
    sessionStorageMock.setItem('ta:video:volume', '0.5');
    sessionStorageMock.setItem('ta:video:muted', 'true');
    expect(loadVolume()).toEqual({ volume: 0.5, muted: true });
  });

  it('local スコープ: localStorage から読む', () => {
    writeScope('local');
    localStorageMock.setItem('ta:video:volume', '0.3');
    localStorageMock.setItem('ta:video:muted', 'false');
    expect(loadVolume()).toEqual({ volume: 0.3, muted: false });
  });

  it('volume を 0〜1 にクランプ（負値→0）', () => {
    writeScope('session');
    sessionStorageMock.setItem('ta:video:volume', '-0.5');
    expect(loadVolume().volume).toBe(0);
  });

  it('volume を 0〜1 にクランプ（>1→1）', () => {
    writeScope('session');
    sessionStorageMock.setItem('ta:video:volume', '1.5');
    expect(loadVolume().volume).toBe(1);
  });

  it('volume が NaN なら 1 にフォールバック', () => {
    writeScope('session');
    sessionStorageMock.setItem('ta:video:volume', 'bad');
    expect(loadVolume().volume).toBe(1);
  });
});

describe('saveVolume / memory スコープ', () => {
  it('memory スコープは sessionStorage/localStorage に書かない', () => {
    writeScope('memory');
    saveVolume({ volume: 0.4, muted: false });
    expect(sessionStorageMock.getItem('ta:video:volume')).toBeNull();
    expect(localStorageMock.getItem('ta:video:volume')).toBeNull();
  });

  it('memory スコープで save→load 往復', () => {
    writeScope('memory');
    saveVolume({ volume: 0.6, muted: true });
    expect(loadVolume()).toEqual({ volume: 0.6, muted: true });
  });

  it('session スコープで save→load 往復', () => {
    writeScope('session');
    saveVolume({ volume: 0.7, muted: false });
    expect(loadVolume()).toEqual({ volume: 0.7, muted: false });
    expect(sessionStorageMock.getItem('ta:video:volume')).toBe('0.7');
  });

  it('local スコープで save→load 往復', () => {
    writeScope('local');
    saveVolume({ volume: 0.2, muted: true });
    expect(loadVolume()).toEqual({ volume: 0.2, muted: true });
    expect(localStorageMock.getItem('ta:video:volume')).toBe('0.2');
  });
});
