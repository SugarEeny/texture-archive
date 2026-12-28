/**
 * useVideoLoopWiring: 区間リピートの巻き戻しの瞬間に、継ぎ目なしループ（MSE）へ入るか
 * シーク方式（保険）で続けるかを選ぶ配線を検証する。
 * api（クリップの生成要求）は外部依存なのでモックし、MediaSource は stubGlobal で差し込む。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoLoopWiring, type UseVideoLoopWiringArgs } from './useVideoLoopWiring';
import { api } from '../../services/api';
import { resetMediaClockForTest } from '../../utils/mediaClock';
import type { VideoClip } from '../../types/video';
import type { VideoController } from './useVideoController';

vi.mock('../../services/api', () => ({
  api: {
    getVideoClip: vi.fn(),
    getVideoClipFileUrl: vi.fn(() => '/clip')
  }
}));

const mockGetVideoClip = vi.mocked(api.getVideoClip);

/** A=10s / B=20s にコマ境界で一致する ready 応答 */
const readyBody = {
  fileName: 'c1.mp4',
  startMs: 10000,
  endMs: 20000,
  periodSec: 10.021,
  mime: 'video/mp4; codecs="avc1.640028, mp4a.40.2"',
  parts: [{ startSec: 0 }, { startSec: 0.52 }]
};
const readyClip: VideoClip = { contentId: 1, ...readyBody };

function makeC(overrides: Partial<VideoController> = {}): VideoController {
  return {
    playing: true,
    currentTime: 0,
    duration: 100,
    muted: false,
    volume: 1,
    rate: 1,
    buffering: false,
    seeking: false,
    intendPlay: true,
    togglePlay: vi.fn(),
    seek: vi.fn(),
    seekBy: vi.fn(),
    toggleMute: vi.fn(),
    setVolume: vi.fn(),
    setRate: vi.fn(),
    ...overrides
  };
}

function baseArgs(overrides: Partial<UseVideoLoopWiringArgs> = {}): UseVideoLoopWiringArgs {
  return {
    contentId: 1,
    fileIndex: 0,
    videoRef: { current: document.createElement('video') },
    c: makeC(),
    descriptorMode: 'direct',
    audioTrackIndex: 0,
    fps: 30,
    duration: 100,
    activeLoop: null,
    enterLoop: vi.fn(),
    exitLoopTo: vi.fn(),
    abandonedLoops: new Set<string>(),
    loopIteration: 0,
    setSwitchTarget: vi.fn(),
    ...overrides
  };
}

class FakeMS {
  static isTypeSupported = vi.fn(() => true);
}

/** A=10 → B=20 でループを張り、ready なクリップが届くまで進める */
async function setupLooping(args: UseVideoLoopWiringArgs) {
  const el = args.videoRef.current as HTMLVideoElement;
  const utils = renderHook((p: UseVideoLoopWiringArgs) => useVideoLoopWiring(p), {
    initialProps: args
  });
  act(() => {
    el.currentTime = 10;
    utils.result.current.toggle();
  });
  act(() => {
    el.currentTime = 20;
    utils.result.current.toggle();
  });
  // デバウンス（800ms）の後に要求し、ready を受け取る
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  vi.mocked(args.c.seek).mockClear();
  return { ...utils, el };
}

function crossB(el: HTMLVideoElement) {
  act(() => {
    el.currentTime = 19.9;
    el.dispatchEvent(new Event('timeupdate'));
  });
  act(() => {
    el.currentTime = 20.1;
    el.dispatchEvent(new Event('timeupdate'));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  resetMediaClockForTest();
  mockGetVideoClip.mockResolvedValue({ status: 'ready', ...readyBody });
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useVideoLoopWiring', () => {
  it('クリップが ready で MSE が使えるなら、巻き戻しの瞬間に継ぎ目なしループへ入る', async () => {
    vi.stubGlobal('MediaSource', FakeMS);
    const args = baseArgs();
    const { el } = await setupLooping(args);

    crossB(el);

    expect(args.enterLoop).toHaveBeenCalledWith(readyClip, 10);
    expect(args.setSwitchTarget).toHaveBeenCalledWith(10);
    // 原本をシークしてから付け替えると無駄な読み込みが走るので、seek はしない
    expect(args.c.seek).not.toHaveBeenCalled();
  });

  it('MSE が無い環境ではシーク方式のまま', async () => {
    const args = baseArgs();
    const { el } = await setupLooping(args);

    crossB(el);

    expect(args.c.seek).toHaveBeenCalledWith(10);
    expect(args.enterLoop).not.toHaveBeenCalled();
  });

  it('isTypeSupported が false ならシーク方式のまま', async () => {
    FakeMS.isTypeSupported.mockReturnValueOnce(false);
    vi.stubGlobal('MediaSource', FakeMS);
    const args = baseArgs();
    const { el } = await setupLooping(args);

    crossB(el);

    expect(args.c.seek).toHaveBeenCalledWith(10);
    expect(args.enterLoop).not.toHaveBeenCalled();
  });

  it('一度失敗した区間（abandonedLoops）はシーク方式のまま', async () => {
    vi.stubGlobal('MediaSource', FakeMS);
    const args = baseArgs({ abandonedLoops: new Set(['1:c1.mp4']) });
    const { el } = await setupLooping(args);

    crossB(el);

    expect(args.c.seek).toHaveBeenCalledWith(10);
    expect(args.enterLoop).not.toHaveBeenCalled();
  });

  it('HLS ではクリップを要求せずシーク方式のまま', async () => {
    vi.stubGlobal('MediaSource', FakeMS);
    const args = baseArgs({ descriptorMode: 'hls' });
    const { el } = await setupLooping(args);

    crossB(el);

    expect(mockGetVideoClip).not.toHaveBeenCalled();
    expect(args.c.seek).toHaveBeenCalledWith(10);
  });

  it('継ぎ目なしループ中は B を越えても巻き戻さず、周回の通知で回数が進む', async () => {
    vi.stubGlobal('MediaSource', FakeMS);
    const args = baseArgs();
    const { el, rerender, result } = await setupLooping(args);
    rerender({ ...args, activeLoop: readyClip });

    crossB(el);
    expect(args.c.seek).not.toHaveBeenCalled();
    expect(args.enterLoop).not.toHaveBeenCalled();
    const before = result.current.range.count;

    rerender({ ...args, activeLoop: readyClip, loopIteration: 1 });
    expect(result.current.range.count).toBe(before + 1);
  });

  it('ループを解除したら原本の今の位置へ戻る', async () => {
    const args = baseArgs();
    const { el, rerender, result } = await setupLooping(args);
    rerender({ ...args, activeLoop: readyClip });
    el.currentTime = 15;

    act(() => result.current.clear());

    expect(args.exitLoopTo).toHaveBeenCalledWith(15);
  });

  it('A/B を動かして区間と合わなくなったら原本へ戻る', async () => {
    const args = baseArgs();
    const { el, rerender, result } = await setupLooping(args);
    rerender({ ...args, activeLoop: readyClip });
    el.currentTime = 12;

    // 1 コマ（1/30 秒）を超えて B を縮める
    act(() => result.current.nudge('b', -1));
    act(() => result.current.nudge('b', -1));

    expect(args.exitLoopTo).toHaveBeenCalledWith(12);
  });

  it('区間と 1 コマ以内で合っている間は原本へ戻らない', async () => {
    const args = baseArgs();
    const { rerender } = await setupLooping(args);
    rerender({ ...args, activeLoop: readyClip });

    expect(args.exitLoopTo).not.toHaveBeenCalled();
  });

  it('アンマウントでループを抜ける（ミニプレイヤーで断片を鳴らし続けない）', async () => {
    const args = baseArgs();
    const { el, unmount } = await setupLooping(args);
    el.currentTime = 13;

    unmount();

    expect(args.exitLoopTo).toHaveBeenCalledWith(13);
  });
});
