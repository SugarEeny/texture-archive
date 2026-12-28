import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readWaveformColors, useWaveformColors } from './useWaveformColors';

afterEach(() => {
  document.documentElement.classList.remove('dark');
  vi.restoreAllMocks();
});

describe('useWaveformColors', () => {
  it('3 色を文字列で返す', () => {
    const c = readWaveformColors();
    expect(typeof c.background).toBe('string');
    expect(typeof c.wave).toBe('string');
    expect(typeof c.accent).toBe('string');
  });

  it('<html> の class が変わったら読み直す', async () => {
    const { result } = renderHook(() => useWaveformColors());
    const before = result.current;
    // jsdom は var() を解決しないので、テーマが変わった後の computed style を差し替えて再読込を確かめる
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      color: 'rgb(1, 2, 3)'
    } as CSSStyleDeclaration);
    await act(async () => {
      document.documentElement.classList.add('dark');
      await Promise.resolve();
    });
    expect(result.current).not.toBe(before);
    expect(result.current.accent).toBe('rgb(1, 2, 3)');
  });
});
