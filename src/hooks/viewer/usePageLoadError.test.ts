import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { usePageLoadError } from './usePageLoadError';

vi.mock('../../services/api', () => ({
  api: {
    describePageLoadFailure: vi.fn()
  }
}));

import { api } from '../../services/api';
const mockDescribe = vi.mocked(api.describePageLoadFailure);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('usePageLoadError', () => {
  it('src が null なら取得しない', () => {
    const { result } = renderHook(() => usePageLoadError(null));
    expect(result.current.message).toBeNull();
    expect(mockDescribe).not.toHaveBeenCalled();
  });

  it('src があれば describePageLoadFailure を呼び、結果を message にする', async () => {
    mockDescribe.mockResolvedValue('サーバの理由');
    const { result } = renderHook(() => usePageLoadError('/api/x'));

    await waitFor(() => expect(result.current.message).toBe('サーバの理由'));
    expect(mockDescribe).toHaveBeenCalledWith('/api/x', expect.any(AbortSignal));
  });

  it('src が変わると前回の取得を中断する（前の signal が abort される）', () => {
    let firstSignal: AbortSignal | undefined;
    mockDescribe.mockImplementation((_url, signal) => {
      firstSignal ??= signal;
      return new Promise<string>(() => {}); // 解決させない（中断だけを確かめる）
    });

    const { rerender } = renderHook(({ src }) => usePageLoadError(src), {
      initialProps: { src: '/api/a' }
    });
    expect(firstSignal?.aborted).toBe(false);

    rerender({ src: '/api/b' });
    expect(firstSignal?.aborted).toBe(true);
  });

  it('アンマウント時に取得を中断する', () => {
    let capturedSignal: AbortSignal | undefined;
    mockDescribe.mockImplementation((_url, signal) => {
      capturedSignal = signal;
      return new Promise<string>(() => {});
    });

    const { unmount } = renderHook(() => usePageLoadError('/api/a'));
    unmount();

    expect(capturedSignal?.aborted).toBe(true);
  });

  it('src が変わったら message を一旦 null に戻す（前回の理由を持ち越さない）', async () => {
    mockDescribe.mockResolvedValue('理由A');
    const { result, rerender } = renderHook(({ src }) => usePageLoadError(src), {
      initialProps: { src: '/api/a' }
    });
    await waitFor(() => expect(result.current.message).toBe('理由A'));

    mockDescribe.mockReturnValue(new Promise<string>(() => {})); // 次はまだ確定しない
    rerender({ src: '/api/b' });
    expect(result.current.message).toBeNull();
  });

  // 鍵（url）一致の結果だけ返す: 中断された取得の結果は無視する
  it('AbortError で reject したら message を更新しない', async () => {
    mockDescribe.mockRejectedValue(new DOMException('aborted', 'AbortError'));
    const { result } = renderHook(() => usePageLoadError('/api/a'));

    // reject が処理される分のマイクロタスクを進める（waitFor だと「変化しない」ことは検証できない）
    await Promise.resolve();
    await Promise.resolve();
    expect(result.current.message).toBeNull();
  });

  it('予期しない例外で reject したら既定文言を message にする', async () => {
    mockDescribe.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => usePageLoadError('/api/a'));

    await waitFor(() => expect(result.current.message).not.toBeNull());
    expect(result.current.message).toBe('この画像を読み込めませんでした');
  });
});
