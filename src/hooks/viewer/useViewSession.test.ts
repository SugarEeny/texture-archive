import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: { startViewSession: vi.fn(), beatViewSession: vi.fn() }
}));
import { api } from '../../services/api';
import { useViewSession, resetViewSessionsForTest } from './useViewSession';

const mockStart = vi.mocked(api.startViewSession);
const mockBeat = vi.mocked(api.beatViewSession);

/** 開始 POST の解決を待つ（フックが sessionId を掴むまで進める） */
async function settle() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  resetViewSessionsForTest();
  mockStart.mockReset().mockResolvedValue(1);
  mockBeat.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useViewSession', () => {
  it('マウントでセッションを開始する', async () => {
    renderHook(() => useViewSession({ contentId: 5, unitKind: 'page' }));
    await settle();

    expect(mockStart).toHaveBeenCalledWith({ contentId: 5, fileIndex: 0, unitKind: 'page' });
  });

  it('記録が無効なら何も送らない', async () => {
    // 設定で閲覧記録を切っている場合
    renderHook(() => useViewSession({ contentId: 5, unitKind: 'page', enabled: false }));
    await settle();

    expect(mockStart).not.toHaveBeenCalled();
  });

  it('contentId が 0（セッション無しの番兵）なら開始しない', async () => {
    renderHook(() => useViewSession({ contentId: 0, unitKind: 'ms' }));
    await settle();

    expect(mockStart).not.toHaveBeenCalled();
  });

  it('一定間隔でハートビートを送る', async () => {
    const { result } = renderHook(() => useViewSession({ contentId: 5, unitKind: 'page' }));
    await settle();

    act(() => {
      result.current.commitUnits(3);
    });
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });

    expect(mockBeat).toHaveBeenCalled();
    const [sessionId, beat] = mockBeat.mock.calls[0];
    expect(sessionId).toBe(1);
    expect(beat.unitDeltas?.reduce((a, b) => a + b, 0)).toBe(3);
  });

  it('送るものが無いハートビートは飛ばさない', async () => {
    // 一時停止したまま置かれた動画。ページ系は「開いている＝見ている」なので常に時間が溜まるが、
    // 動画・音声は再生状態が一次情報源なので停止中は何も溜まらない
    renderHook(() => useViewSession({ contentId: 5, unitKind: 'ms', isPlaying: false }));
    await settle();

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });

    expect(mockBeat).not.toHaveBeenCalled();
  });

  it('ページ系は開いている間ずっと閲覧時間を積む', async () => {
    // めくらずに読んでいる時間を落とさない（進捗イベント方式ではこれが取れない）
    renderHook(() => useViewSession({ contentId: 5, unitKind: 'page' }));
    await settle();

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });

    expect(mockBeat.mock.calls[0][1].activeMsDelta).toBe(30_000);
  });

  it('アンマウント直後は確定させず、すぐ再マウントされたら同じセッションを続ける', async () => {
    // StrictMode の mount→cleanup→mount で2セッションに割れるのを防ぐ
    const first = renderHook(() => useViewSession({ contentId: 5, unitKind: 'page' }));
    await settle();
    first.unmount();

    // 猶予中は final を送らない
    expect(mockBeat).not.toHaveBeenCalled();

    renderHook(() => useViewSession({ contentId: 5, unitKind: 'page' }));
    await settle();
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });

    // 開始 POST は1回のまま、final も飛んでいない
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockBeat.mock.calls.some((c) => c[1].final)).toBe(false);
  });

  it('猶予を過ぎたら final を送って確定する', async () => {
    const { result, unmount } = renderHook(() =>
      useViewSession({ contentId: 5, unitKind: 'page' })
    );
    await settle();
    act(() => {
      result.current.commitUnits(2);
    });
    unmount();

    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });

    const final = mockBeat.mock.calls.find((c) => c[1].final);
    expect(final).toBeDefined();
    expect(final?.[1].unitDeltas?.reduce((a, b) => a + b, 0)).toBe(2);
  });

  it('作品が変わったら前のセッションを確定して新しく開始する', async () => {
    mockStart.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const { rerender } = renderHook(
      ({ id }: { id: number }) => useViewSession({ contentId: id, unitKind: 'page' }),
      { initialProps: { id: 5 } }
    );
    await settle();

    rerender({ id: 6 });
    await settle();
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });

    expect(mockStart).toHaveBeenCalledTimes(2);
    expect(mockStart.mock.calls[1][0].contentId).toBe(6);
  });

  it('離脱時は keepalive で送る', async () => {
    const { result } = renderHook(() => useViewSession({ contentId: 5, unitKind: 'page' }));
    await settle();
    act(() => {
      result.current.commitUnits(1);
    });

    await act(async () => {
      Object.defineProperty(document, 'visibilityState', {
        value: 'hidden',
        configurable: true
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    const call = mockBeat.mock.calls.at(-1);
    expect(call?.[2]?.keepalive).toBe(true);
    // 裏に回っただけで打ち切らない（PiP や音声のバックグラウンド再生が続くため）
    expect(call?.[1].final).toBeFalsy();
  });

  it('開始に失敗してもハートビートで例外を出さない', async () => {
    mockStart.mockRejectedValue(new Error('404'));
    const { result } = renderHook(() => useViewSession({ contentId: 5, unitKind: 'page' }));
    await settle();

    act(() => {
      result.current.commitUnits(1);
    });
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });

    expect(mockBeat).not.toHaveBeenCalled();
  });
});
