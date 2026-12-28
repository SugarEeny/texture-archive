import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDebouncedValue } from './useDebouncedValue';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useDebouncedValue', () => {
  it('初回は待たずに初期値をそのまま返す', () => {
    const { result } = renderHook(() => useDebouncedValue('a', 250));
    expect(result.current).toBe('a');
  });

  it('値が変わっても delay 経過までは古い値を返し、経過後に新しい値になる', () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 250),
      { initialProps: { value: 'a' } }
    );

    rerender({ value: 'b' });
    expect(result.current).toBe('a');

    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(result.current).toBe('a');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe('b');
  });

  // 「タグを連続タップしても一覧の取得は1回」の土台になる振る舞い
  it('delay 内の連続変更は中間値を飛ばし、最後の値だけが反映される', () => {
    const seen: string[] = [];
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 250),
      { initialProps: { value: 'a' } }
    );

    rerender({ value: 'b' });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    seen.push(result.current);

    rerender({ value: 'c' });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    seen.push(result.current);

    rerender({ value: 'd' });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    seen.push(result.current);

    expect(seen).toEqual(['a', 'a', 'd']);
  });
});
