/**
 * useVideoLoopClip: 区間クリップの生成要求・ポーリング・再要求判定を検証する。
 * api は全てモックし、fake timers でデバウンス/ポーリング間隔を制御する。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoLoopClip, type UseVideoLoopClipArgs } from './useVideoLoopClip';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: {
    getVideoClip: vi.fn(),
    getVideoClipFileUrl: vi.fn((id: number, fileName: string) => `/api/clip/${id}/${fileName}`)
  }
}));

const mockGetVideoClip = vi.mocked(api.getVideoClip);

/** baseArgs の A/B（1000〜5000）にコマ境界で一致する ready 応答の中身（status 以外） */
const readyBody = {
  fileName: 'clip1.mp4',
  startMs: 1000,
  endMs: 5000,
  periodSec: 4.02,
  mime: 'video/mp4; codecs="avc1.640028, mp4a.40.2"',
  parts: [{ startSec: 0 }, { startSec: 0.52 }]
};

function baseArgs(overrides: Partial<UseVideoLoopClipArgs> = {}): UseVideoLoopClipArgs {
  return {
    contentId: 1,
    fileIndex: 0,
    audioTrackIndex: 0,
    descriptorMode: 'direct',
    loopPhase: 'looping',
    aMs: 1000,
    bMs: 5000,
    exitClip: vi.fn(),
    ...overrides
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useVideoLoopClip', () => {
  it('mode が direct のときだけ要求する（hls では要求しない）', async () => {
    mockGetVideoClip.mockResolvedValue({ status: 'pending', retryAfterMs: 500 });
    const { rerender } = renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs({ descriptorMode: 'hls' })
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(mockGetVideoClip).not.toHaveBeenCalled();

    rerender(baseArgs({ descriptorMode: 'direct' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockGetVideoClip).toHaveBeenCalledWith(1, {
      fileIndex: 0,
      startMs: 1000,
      endMs: 5000,
      audioTrackIndex: 0
    });
  });

  it('loopPhase が looping でなければ要求しない', async () => {
    renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs({ loopPhase: 'armed', bMs: null })
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(mockGetVideoClip).not.toHaveBeenCalled();
  });

  it('pending をポーリングして ready になったら readyClip を返す', async () => {
    mockGetVideoClip
      .mockResolvedValueOnce({ status: 'pending', retryAfterMs: 500 })
      .mockResolvedValueOnce({
        status: 'ready',
        ...readyBody
      });

    const { result } = renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs()
    });

    expect(result.current.readyClip).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(mockGetVideoClip).toHaveBeenCalledTimes(2);
    expect(result.current.readyClip).toEqual({
      contentId: 1,
      ...readyBody
    });
  });

  it('クリップが今の A/B と 1 コマ以内で一致している間は再要求しない', async () => {
    mockGetVideoClip.mockResolvedValue({
      status: 'ready',
      ...readyBody
    });

    const { result, rerender } = renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs()
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(1);

    // B が 20ms ずれた（30fps の 1 コマ = 33ms 以内）。800ms 経っても再要求しない
    rerender(baseArgs({ bMs: 5020 }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });

    expect(mockGetVideoClip).toHaveBeenCalledTimes(1);
    expect(result.current.readyClip).toEqual({
      contentId: 1,
      ...readyBody
    });
  });

  it('A/B がクリップから 1 コマを超えてずれたら 800ms デバウンスしてから再要求する', async () => {
    mockGetVideoClip.mockResolvedValue({
      status: 'ready',
      ...readyBody
    });

    const { rerender } = renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs()
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(1);

    // B を大きく伸ばして窓[0,7000]の外に出す
    rerender(baseArgs({ bMs: 8000 }));

    // デバウンス settle 前はまだ再要求しない
    await act(async () => {
      await vi.advanceTimersByTimeAsync(799);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(2);
    expect(mockGetVideoClip).toHaveBeenLastCalledWith(1, {
      fileIndex: 0,
      startMs: 1000,
      endMs: 8000,
      audioTrackIndex: 0
    });
  });

  it('failed はその窓を二度と要求しない', async () => {
    mockGetVideoClip.mockResolvedValue({ status: 'failed' });

    const { result } = renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs()
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(1);
    expect(result.current.readyClip).toBeNull();

    // 同じ窓のまま時間が経っても再要求しない
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(1);
  });

  it('unsupported はその窓を二度と要求しない', async () => {
    mockGetVideoClip.mockResolvedValue({ status: 'unsupported' });

    renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs()
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(1);
  });

  it('ネットワークエラーもその窓を二度と要求しない', async () => {
    mockGetVideoClip.mockRejectedValue(new Error('network'));

    renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs()
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(1);
  });

  it('ポーリングが90秒を超えたら諦めて再要求しない', async () => {
    mockGetVideoClip.mockResolvedValue({ status: 'pending', retryAfterMs: 10_000 });

    renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs()
    });

    // 10秒間隔で9回ポーリング(=90秒)した時点で打ち切られるはず
    await act(async () => {
      await vi.advanceTimersByTimeAsync(95_000);
    });
    const callsAtTimeout = mockGetVideoClip.mock.calls.length;
    expect(callsAtTimeout).toBeGreaterThan(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(mockGetVideoClip).toHaveBeenCalledTimes(callsAtTimeout);
  });

  it('アンマウントで必ず exitClip を呼ぶ', () => {
    const exitClip = vi.fn();
    const { unmount } = renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs({ exitClip })
    });

    expect(exitClip).not.toHaveBeenCalled();
    unmount();
    expect(exitClip).toHaveBeenCalledTimes(1);
  });

  it('content/file/音声トラックが変わったら readyClip をリセットする', async () => {
    mockGetVideoClip.mockResolvedValue({
      status: 'ready',
      ...readyBody
    });

    const { result, rerender } = renderHook((p: UseVideoLoopClipArgs) => useVideoLoopClip(p), {
      initialProps: baseArgs()
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.readyClip).not.toBeNull();

    rerender(baseArgs({ fileIndex: 1 }));
    expect(result.current.readyClip).toBeNull();
  });
});
