import { describe, it, expect, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useMenuOutsideShield } from './useMenuOutsideShield';

describe('useMenuOutsideShield', () => {
  afterEach(() => {
    document.body.style.pointerEvents = '';
  });

  it('開くと body の pointer-events が none になる', () => {
    const { result } = renderHook(() => useMenuOutsideShield());
    result.current.onOpenChange(true);
    expect(document.body.style.pointerEvents).toBe('none');
  });

  it('閉じると body の pointer-events が元の値に復元される', () => {
    document.body.style.pointerEvents = 'auto';
    const { result } = renderHook(() => useMenuOutsideShield());
    result.current.onOpenChange(true);
    result.current.onOpenChange(false);
    expect(document.body.style.pointerEvents).toBe('auto');
  });

  it('元の値が空なら空に復元される', () => {
    const { result } = renderHook(() => useMenuOutsideShield());
    result.current.onOpenChange(true);
    result.current.onOpenChange(false);
    expect(document.body.style.pointerEvents).toBe('');
  });

  it('二重に開いても none を元の値として記憶しない', () => {
    const { result } = renderHook(() => useMenuOutsideShield());
    result.current.onOpenChange(true);
    result.current.onOpenChange(true);
    result.current.onOpenChange(false);
    expect(document.body.style.pointerEvents).toBe('');
  });

  it('開いていない状態で閉じても body を変更しない', () => {
    document.body.style.pointerEvents = 'auto';
    const { result } = renderHook(() => useMenuOutsideShield());
    result.current.onOpenChange(false);
    expect(document.body.style.pointerEvents).toBe('auto');
  });

  it('開いたままアンマウントされても復元される（仮想リストでのアンマウント対策）', () => {
    const { result, unmount } = renderHook(() => useMenuOutsideShield());
    result.current.onOpenChange(true);
    unmount();
    expect(document.body.style.pointerEvents).toBe('');
  });
});
