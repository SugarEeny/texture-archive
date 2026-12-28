import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDocumentProgress } from './useDocumentProgress';
import { invalidateCache } from '../../useContentsCache';

const putProgressMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../../services/api', () => ({ api: { putProgress: putProgressMock } }));
vi.mock('../../useContentsCache', () => ({ invalidateCache: vi.fn() }));

const mockSuppressed = vi.hoisted(() => vi.fn(() => false));
vi.mock('../../../utils/bookmarkListProgressSuppression', () => ({
  isProgressWriteSuppressed: mockSuppressed
}));

describe('useDocumentProgress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    putProgressMock.mockClear();
    mockSuppressed.mockReturnValue(false);
    vi.mocked(invalidateCache).mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('総文字数を write-once で送信する（初回のみ）', () => {
    const { rerender } = renderHook(
      ({ total }: { total: number | null }) => useDocumentProgress(7, 0, total, false),
      { initialProps: { total: null as number | null } }
    );
    expect(putProgressMock).not.toHaveBeenCalled();
    rerender({ total: 5000 });
    expect(putProgressMock).toHaveBeenCalledWith(7, 0, undefined, 5000);
    rerender({ total: 5000 });
    expect(putProgressMock).toHaveBeenCalledTimes(1);
  });

  it('write-once 登録が成功したら invalidateCache を呼び一覧へ反映させる', async () => {
    const { rerender } = renderHook(
      ({ total }: { total: number | null }) => useDocumentProgress(7, 0, total, false),
      { initialProps: { total: null as number | null } }
    );
    // 送信対象が無い間は無効化しない
    expect(invalidateCache).not.toHaveBeenCalled();

    await act(async () => {
      rerender({ total: 5000 });
      // putProgress の resolve → .then(invalidateCache) の microtask を流す
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(putProgressMock).toHaveBeenCalledWith(7, 0, undefined, 5000);
    expect(invalidateCache).toHaveBeenCalledTimes(1);
  });

  it('anchorOffset の変化を 1 秒デバウンスで保存する', () => {
    const { rerender } = renderHook(
      ({ offset }: { offset: number }) => useDocumentProgress(7, offset, null, false),
      { initialProps: { offset: 0 } }
    );
    rerender({ offset: 120 });
    rerender({ offset: 240 });
    vi.advanceTimersByTime(1100);
    const offsetCalls = putProgressMock.mock.calls.filter((c) => c[3] === undefined);
    expect(offsetCalls).toEqual([[7, 240, undefined]]);
  });

  it('最終ページ到達時は isFinished=true を送る', () => {
    const { rerender } = renderHook(
      ({ offset, atEnd }: { offset: number; atEnd: boolean }) =>
        useDocumentProgress(7, offset, null, atEnd),
      { initialProps: { offset: 0, atEnd: false } }
    );
    rerender({ offset: 900, atEnd: true });
    vi.advanceTimersByTime(1100);
    expect(putProgressMock).toHaveBeenCalledWith(7, 900, true);
  });

  it('連続再生で位置を残さない設定のときは、総文字数の登録（位置つき）も送らない', () => {
    mockSuppressed.mockReturnValue(true);
    const { rerender } = renderHook(
      ({ total }: { total: number | null }) => useDocumentProgress(7, 0, total, false),
      { initialProps: { total: null as number | null } }
    );
    rerender({ total: 5000 });
    expect(putProgressMock).not.toHaveBeenCalled();
  });
});
