import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useObjectUrl } from './useObjectUrl';

let seq = 0;
const revoke = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  seq = 0;
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => `blob:u${++seq}`), revokeObjectURL: revoke });
});

describe('useObjectUrl', () => {
  it('file の object URL を返す・null なら作らない', () => {
    const f = new File(['x'], 'a.jpg');
    expect(renderHook(() => useObjectUrl(f)).result.current).toBe('blob:u1');
    expect(renderHook(() => useObjectUrl(null)).result.current).toBeNull();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('切り替えで前の URL を revoke し、新しい URL を返す', () => {
    const a = new File(['x'], 'a.jpg');
    const b = new File(['x'], 'b.jpg');
    const { result, rerender } = renderHook(({ f }) => useObjectUrl(f), { initialProps: { f: a } });
    rerender({ f: b });
    expect(revoke).toHaveBeenCalledWith('blob:u1');
    expect(result.current).toBe('blob:u2');
  });

  it('アンマウントで revoke', () => {
    const f = new File(['x'], 'a.jpg');
    const { unmount } = renderHook(() => useObjectUrl(f));
    unmount();
    expect(revoke).toHaveBeenCalledWith('blob:u1');
  });
});
