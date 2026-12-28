import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useDocumentRestoreSettle } from './useDocumentRestoreSettle';

describe('useDocumentRestoreSettle', () => {
  beforeEach(() => {
    // rAF を同期実行にして settle の 2 フレーム待ちを潰す（実機のレイアウト確定待ちを模す）
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('enabled 時にレイアウト確定後 settled=true になり initialOffset へ一度だけ再ピンする', async () => {
    const gotoOffset = vi.fn();
    const { result } = renderHook(() =>
      useDocumentRestoreSettle({ enabled: true, initialOffset: 1279, gotoOffset, container: null })
    );
    expect(result.current.settled).toBe(false);
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect(gotoOffset).toHaveBeenCalledTimes(1);
    expect(gotoOffset).toHaveBeenCalledWith(1279);
  });

  it('enabled=false の間は再ピンせず settled=false のまま', async () => {
    const gotoOffset = vi.fn();
    const { result } = renderHook(() =>
      useDocumentRestoreSettle({ enabled: false, initialOffset: 1279, gotoOffset, container: null })
    );
    await Promise.resolve();
    expect(gotoOffset).not.toHaveBeenCalled();
    expect(result.current.settled).toBe(false);
  });

  it('再レンダーしても再ピンは一度きり', async () => {
    const gotoOffset = vi.fn();
    const { result, rerender } = renderHook(
      ({ off }: { off: number }) =>
        useDocumentRestoreSettle({ enabled: true, initialOffset: off, gotoOffset, container: null }),
      { initialProps: { off: 1279 } }
    );
    await waitFor(() => expect(result.current.settled).toBe(true));
    rerender({ off: 1279 });
    await Promise.resolve();
    expect(gotoOffset).toHaveBeenCalledTimes(1);
  });
});
