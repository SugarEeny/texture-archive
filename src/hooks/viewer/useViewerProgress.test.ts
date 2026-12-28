import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useViewerProgress } from './useViewerProgress';

vi.mock('../../services/api', () => ({
  api: {
    putProgress: vi.fn().mockResolvedValue(undefined)
  }
}));

const mockInvalidateCache = vi.fn();
vi.mock('../../hooks/useContentsCache', () => ({
  invalidateCache: (...args: unknown[]) => mockInvalidateCache(...args)
}));

const mockSuppressed = vi.hoisted(() => vi.fn(() => false));
vi.mock('../../utils/bookmarkListProgressSuppression', () => ({
  isProgressWriteSuppressed: mockSuppressed
}));

import { api } from '../../services/api';

describe('useViewerProgress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockSuppressed.mockReturnValue(false);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('マウント直後は putProgress を呼ばない', () => {
    renderHook(() => useViewerProgress(1, 3));
    expect(vi.mocked(api.putProgress)).not.toHaveBeenCalled();
  });

  it('pageNumber 変化後 1 秒経過で putProgress を呼ぶ', async () => {
    const { rerender } = renderHook(({ page }) => useViewerProgress(1, page), {
      initialProps: { page: 1 }
    });
    rerender({ page: 2 });
    expect(vi.mocked(api.putProgress)).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(vi.mocked(api.putProgress)).toHaveBeenCalledWith(1, 2, undefined);
  });

  it('1 秒以内に再度変化したら debounce でまとめる', async () => {
    const { rerender } = renderHook(({ page }) => useViewerProgress(1, page), {
      initialProps: { page: 1 }
    });
    rerender({ page: 2 });
    rerender({ page: 3 });
    await vi.runAllTimersAsync();
    expect(vi.mocked(api.putProgress)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.putProgress)).toHaveBeenCalledWith(1, 3, undefined);
  });

  it('アンマウント時に保留中（デバウンス未発火）の進捗を即フラッシュする', () => {
    // 速いページ送りで 1 秒以内に閉じても直近位置が失われないための保証
    const { rerender, unmount } = renderHook(({ page }) => useViewerProgress(1, page), {
      initialProps: { page: 1 }
    });
    rerender({ page: 2 });
    unmount();
    expect(vi.mocked(api.putProgress)).toHaveBeenCalledWith(1, 2, undefined);
  });

  it('デバウンス発火後にアンマウントしても二重送信しない', async () => {
    const { rerender, unmount } = renderHook(({ page }) => useViewerProgress(1, page), {
      initialProps: { page: 1 }
    });
    rerender({ page: 2 });
    await vi.runAllTimersAsync();
    expect(vi.mocked(api.putProgress)).toHaveBeenCalledTimes(1);
    unmount();
    expect(vi.mocked(api.putProgress)).toHaveBeenCalledTimes(1);
  });

  it('変化がなければアンマウントで putProgress を呼ばない', () => {
    const { unmount } = renderHook(() => useViewerProgress(1, 3));
    unmount();
    expect(vi.mocked(api.putProgress)).not.toHaveBeenCalled();
  });

  it('アンマウントのフラッシュ後に invalidateCache を呼ぶ', async () => {
    const { rerender, unmount } = renderHook(({ page }) => useViewerProgress(1, page), {
      initialProps: { page: 1 }
    });
    rerender({ page: 2 });
    unmount();
    await vi.runAllTimersAsync();
    expect(mockInvalidateCache).toHaveBeenCalledTimes(1);
  });

  it('保存成功後に invalidateCache を呼ぶ', async () => {
    const { rerender } = renderHook(({ page }) => useViewerProgress(1, page), {
      initialProps: { page: 1 }
    });
    rerender({ page: 3 });
    await vi.runAllTimersAsync();
    expect(mockInvalidateCache).toHaveBeenCalledTimes(1);
  });

  it('保存失敗時は invalidateCache を呼ばない', async () => {
    vi.mocked(api.putProgress).mockRejectedValueOnce(new Error('network error'));
    const { rerender } = renderHook(({ page }) => useViewerProgress(1, page), {
      initialProps: { page: 1 }
    });
    rerender({ page: 4 });
    await vi.runAllTimersAsync();
    expect(mockInvalidateCache).not.toHaveBeenCalled();
  });

  it('連続再生で位置を残さない設定のときは、デバウンス後も離脱時も putProgress を呼ばない', async () => {
    mockSuppressed.mockReturnValue(true);
    const { rerender, unmount } = renderHook(({ page }) => useViewerProgress(1, page), {
      initialProps: { page: 1 }
    });
    rerender({ page: 2 });
    await vi.runAllTimersAsync();
    rerender({ page: 3 });
    unmount();
    expect(vi.mocked(api.putProgress)).not.toHaveBeenCalled();
  });
});
