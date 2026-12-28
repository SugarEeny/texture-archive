import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useNativeFullscreen } from './useNativeFullscreen';

function stubFullscreenApi(options?: { supported?: boolean }) {
  const requestFullscreen = vi.fn().mockResolvedValue(undefined);
  const exitFullscreen = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    configurable: true,
    value: options?.supported === false ? undefined : requestFullscreen
  });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
  return { requestFullscreen, exitFullscreen };
}

function setFullscreenElement(el: Element | null) {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: el });
  document.dispatchEvent(new Event('fullscreenchange'));
}

afterEach(() => {
  Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
  Reflect.deleteProperty(document, 'exitFullscreen');
  Reflect.deleteProperty(document, 'fullscreenElement');
});

describe('useNativeFullscreen', () => {
  it('Fullscreen API 非対応環境では supported=false / toggle は no-op', () => {
    stubFullscreenApi({ supported: false });
    const { result } = renderHook(() => useNativeFullscreen());
    expect(result.current.supported).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.isFullscreen).toBe(false);
  });

  it('全画面でないとき toggle で requestFullscreen を呼ぶ', () => {
    const { requestFullscreen } = stubFullscreenApi();
    const { result } = renderHook(() => useNativeFullscreen());
    expect(result.current.supported).toBe(true);
    act(() => result.current.toggle());
    expect(requestFullscreen).toHaveBeenCalled();
  });

  it('全画面のとき toggle で exitFullscreen を呼ぶ', () => {
    const { exitFullscreen } = stubFullscreenApi();
    const { result } = renderHook(() => useNativeFullscreen());
    act(() => setFullscreenElement(document.documentElement));
    expect(result.current.isFullscreen).toBe(true);
    act(() => result.current.toggle());
    expect(exitFullscreen).toHaveBeenCalled();
  });

  it('fullscreenchange で isFullscreen が追従する', () => {
    stubFullscreenApi();
    const { result } = renderHook(() => useNativeFullscreen());
    expect(result.current.isFullscreen).toBe(false);
    act(() => setFullscreenElement(document.documentElement));
    expect(result.current.isFullscreen).toBe(true);
    act(() => setFullscreenElement(null));
    expect(result.current.isFullscreen).toBe(false);
  });
});
