import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDevicePixelRatio } from './useDevicePixelRatio';

// window.devicePixelRatio は jsdom で未設定のため configurable: true で定義する
function setDpr(value: number) {
  Object.defineProperty(window, 'devicePixelRatio', {
    writable: true,
    configurable: true,
    value
  });
}

describe('useDevicePixelRatio', () => {
  afterEach(() => {
    // テスト間の DPR リセット
    setDpr(1);
    vi.restoreAllMocks();
  });

  it('devicePixelRatio が未定義のとき 1 を返す', () => {
    Object.defineProperty(window, 'devicePixelRatio', {
      writable: true,
      configurable: true,
      value: undefined
    });
    const { result } = renderHook(() => useDevicePixelRatio());
    expect(result.current).toBe(1);
  });

  it('devicePixelRatio = 1 のとき 1 を返す', () => {
    setDpr(1);
    const { result } = renderHook(() => useDevicePixelRatio());
    expect(result.current).toBe(1);
  });

  it('devicePixelRatio = 2 のとき 2 を返す', () => {
    setDpr(2);
    const { result } = renderHook(() => useDevicePixelRatio());
    expect(result.current).toBe(2);
  });

  it('DPR が変化したとき（change イベント）新しい値を返す', () => {
    setDpr(1);
    const { result } = renderHook(() => useDevicePixelRatio());
    expect(result.current).toBe(1);

    // matchMedia mock から change ハンドラを取得
    const mql = (window.matchMedia as ReturnType<typeof vi.fn>).mock.results.at(-1)?.value as {
      addEventListener: ReturnType<typeof vi.fn>;
    };
    const changeHandler = mql?.addEventListener.mock.calls.find(
      (c: unknown[]) => c[0] === 'change'
    )?.[1] as (() => void) | undefined;

    // DPR を 2 に更新して change イベントを発火
    setDpr(2);
    act(() => {
      changeHandler?.();
    });

    expect(result.current).toBe(2);
  });

  it('matchMedia が利用できない環境でもエラーにならない', () => {
    const original = window.matchMedia;
    // @ts-expect-error intentional
    window.matchMedia = undefined;
    setDpr(1);
    expect(() => renderHook(() => useDevicePixelRatio())).not.toThrow();
    window.matchMedia = original;
  });
});
