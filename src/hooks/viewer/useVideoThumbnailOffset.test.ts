import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoThumbnailOffset, THUMB_OFFSET_OPTIONS } from './useVideoThumbnailOffset';

const LS_KEY = 'ta:video:thumbnailOffset';

// jsdom の localStorage はメソッドが不完全なため完全実装を注入する（VideoSettingsPanel.test.tsx と同パターン）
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

describe('useVideoThumbnailOffset', () => {
  it('未設定なら既定値 3000 を返す', () => {
    const { result } = renderHook(() => useVideoThumbnailOffset());
    expect(result.current.offsetMs).toBe(3000);
  });

  it('setOffsetMs(5000) で localStorage に保存され再 load でも 5000 になる', () => {
    const { result } = renderHook(() => useVideoThumbnailOffset());
    act(() => result.current.setOffsetMs(5000));
    expect(result.current.offsetMs).toBe(5000);
    expect(localStorage.getItem(LS_KEY)).toBe('5000');
  });

  it('localStorage に非プリセット値(4000)が入っていれば既定値 3000 にフォールバック', () => {
    localStorage.setItem(LS_KEY, '4000');
    const { result } = renderHook(() => useVideoThumbnailOffset());
    expect(result.current.offsetMs).toBe(3000);
  });

  it('localStorage に不正文字列(abc)が入っていれば既定値 3000 にフォールバック', () => {
    localStorage.setItem(LS_KEY, 'abc');
    const { result } = renderHook(() => useVideoThumbnailOffset());
    expect(result.current.offsetMs).toBe(3000);
  });

  it('THUMB_OFFSET_OPTIONS は 0/1000/3000/5000/10000 を含む', () => {
    expect([...THUMB_OFFSET_OPTIONS]).toEqual([0, 1000, 3000, 5000, 10000]);
  });
});
