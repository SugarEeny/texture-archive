import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAdultChoice } from './useAdultChoice';

describe('useAdultChoice', () => {
  it('初期値を null / false / true から unset / no / yes へ写す', () => {
    expect(renderHook(() => useAdultChoice(null)).result.current.value).toBe('unset');
    expect(renderHook(() => useAdultChoice(false)).result.current.value).toBe('no');
    expect(renderHook(() => useAdultChoice(true)).result.current.value).toBe('yes');
  });

  it('未変更なら dirty でなく submitAdult は undefined', () => {
    const { result } = renderHook(() => useAdultChoice(true));
    expect(result.current.isDirty).toBe(false);
    expect(result.current.submitAdult).toBeUndefined();
  });

  it('変えると dirty になり submitAdult は boolean | null になる', () => {
    const { result } = renderHook(() => useAdultChoice(null));
    act(() => result.current.setValue('yes'));
    expect(result.current.isDirty).toBe(true);
    expect(result.current.submitAdult).toBe(true);
    act(() => result.current.setValue('no'));
    expect(result.current.submitAdult).toBe(false);
  });

  it('あり から 未設定 へ戻す変更は null として送る', () => {
    const { result } = renderHook(() => useAdultChoice(true));
    act(() => result.current.setValue('unset'));
    expect(result.current.submitAdult).toBeNull();
  });

  it('元の値へ戻せば未変更に戻る', () => {
    const { result } = renderHook(() => useAdultChoice(false));
    act(() => result.current.setValue('yes'));
    act(() => result.current.setValue('no'));
    expect(result.current.isDirty).toBe(false);
    expect(result.current.submitAdult).toBeUndefined();
  });

  it('resetAfterSubmit で初期値へ戻る', () => {
    const { result } = renderHook(() => useAdultChoice(null));
    act(() => result.current.setValue('yes'));
    act(() => result.current.resetAfterSubmit());
    expect(result.current.value).toBe('unset');
    expect(result.current.isDirty).toBe(false);
  });
});
