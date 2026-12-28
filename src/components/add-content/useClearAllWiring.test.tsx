import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useClearAllWiring } from './useClearAllWiring';
import { AddPageResetContext } from '../../contexts/AddPageResetContext';

function wrapperWith(reset: (() => void) | undefined) {
  return ({ children }: { children: ReactNode }) => (
    <AddPageResetContext.Provider value={reset}>{children}</AddPageResetContext.Provider>
  );
}

describe('useClearAllWiring', () => {
  it('dirty でないとき clearAllDisabled', () => {
    const { result } = renderHook(() => useClearAllWiring(false), {
      wrapper: wrapperWith(vi.fn())
    });
    expect(result.current.clearAllDisabled).toBe(true);
  });

  it('onClearAll で確認が開き、確定で reset を呼んで閉じる', () => {
    const reset = vi.fn();
    const { result } = renderHook(() => useClearAllWiring(true), { wrapper: wrapperWith(reset) });
    expect(result.current.clearAllDisabled).toBe(false);
    act(() => result.current.onClearAll?.());
    expect(result.current.dialogProps.open).toBe(true);
    act(() => result.current.dialogProps.onConfirm());
    expect(reset).toHaveBeenCalledTimes(1);
    expect(result.current.dialogProps.open).toBe(false);
  });

  it('キャンセルでは reset しない', () => {
    const reset = vi.fn();
    const { result } = renderHook(() => useClearAllWiring(true), { wrapper: wrapperWith(reset) });
    act(() => result.current.onClearAll?.());
    act(() => result.current.dialogProps.onCancel());
    expect(reset).not.toHaveBeenCalled();
    expect(result.current.dialogProps.open).toBe(false);
  });

  it('Provider 外では onClearAll が undefined', () => {
    const { result } = renderHook(() => useClearAllWiring(true));
    expect(result.current.onClearAll).toBeUndefined();
  });
});
