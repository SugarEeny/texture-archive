// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, act } from '@testing-library/react';
import { FakeMediaSource } from '../../test-utils/fakeMediaSource';
import { useVideoPlayback } from './useVideoPlayback';
import type { VideoPlaybackSource, VideoMseLoopDescriptor, VideoQuality } from '../../types/video';

const parts = [{ startSec: 0 }, { startSec: 2 }, { startSec: 4 }];
const INIT = 255;
const bytes = (n: number) => new Uint8Array([n]).buffer;

const base = {
  codec: null,
  height: null,
  durationMs: null,
  fps: null,
  qualities: [] as VideoQuality[]
};
const direct: VideoPlaybackSource = {
  ...base,
  mode: 'direct',
  url: '/v.mp4',
  audioTracks: [],
  audioTrack: null
};
const mseLoop: VideoMseLoopDescriptor = {
  ...base,
  mode: 'mse-loop',
  audioTracks: [],
  audioTrack: null,
  clip: {
    contentId: 1,
    fileName: 'c.mp4',
    startMs: 10000,
    endMs: 16000,
    periodSec: 6,
    mime: 'video/mp4; codecs="avc1.64001f"',
    parts
  }
};

// jsdom に MSE が無いため、window に FakeMediaSource を差し込む（テスト後に必ず戻す）
const holder: { ms: FakeMediaSource | null } = { ms: null };
class MS extends FakeMediaSource {
  constructor() {
    super({
      describe: (data) => {
        const n = new Uint8Array(data)[0];
        return n === INIT ? null : { startSec: parts[n].startSec, durationSec: 2 };
      }
    });
    holder.ms = this;
  }
}
const urlApi = { createObjectURL: vi.fn(() => 'blob:fake'), revokeObjectURL: vi.fn() };
const original = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
const fetchMock = vi.fn();

function makeVideo() {
  const video = document.createElement('video');
  video.load = vi.fn();
  return video;
}

function setup(initial: VideoPlaybackSource | null, resumeAt = 0) {
  const video = makeVideo();
  const videoRef = { current: video };
  const resumeAtRef = { current: resumeAt };
  const handlers = { onFatal: vi.fn(), onIteration: vi.fn() };
  const view = renderHook(
    (d: VideoPlaybackSource | null) => useVideoPlayback(videoRef, d, resumeAtRef, handlers),
    { initialProps: initial }
  );
  return { video, resumeAtRef, handlers, view };
}

/** attach の sourceopen を発火し、先読みが入るまで待つ */
async function openAndSettle() {
  const ms = holder.ms as FakeMediaSource;
  act(() => ms.open());
  await vi.waitFor(() => expect(ms.sourceBuffers[0]?.appendLog.length).toBeGreaterThanOrEqual(3));
}

describe('useVideoPlayback', () => {
  beforeEach(() => {
    holder.ms = null;
    urlApi.createObjectURL.mockClear();
    urlApi.revokeObjectURL.mockClear();
    URL.createObjectURL = urlApi.createObjectURL;
    URL.revokeObjectURL = urlApi.revokeObjectURL;
    vi.stubGlobal('MediaSource', MS);
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string) => ({
      ok: true,
      arrayBuffer: async () =>
        bytes(/part=(\d+)/.exec(url)?.[1] ? Number(/part=(\d+)/.exec(url)![1]) : INIT)
    }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    URL.createObjectURL = original.createObjectURL;
    URL.revokeObjectURL = original.revokeObjectURL;
  });

  describe('direct（既存の挙動）', () => {
    it('video.src に URL を設定し、loadedmetadata で resumeAt へ戻して seeked で完了する', () => {
      const { video, resumeAtRef, view } = setup(direct, 5);
      expect(video.getAttribute('src')).toBe('/v.mp4');
      expect(view.result.current.reloading).toBe(true);
      act(() => video.dispatchEvent(new Event('loadedmetadata')));
      expect(video.currentTime).toBe(5);
      expect(resumeAtRef.current).toBe(0);
      act(() => video.dispatchEvent(new Event('seeked')));
      expect(view.result.current.reloading).toBe(false);
    });

    it('resumeAt が 0 なら canplay で完了する', () => {
      const { video, view } = setup(direct);
      act(() => video.dispatchEvent(new Event('canplay')));
      expect(view.result.current.reloading).toBe(false);
    });
  });

  describe('mse-loop', () => {
    it('attachMseLoop が src（blob）を付ける。descriptor の URL は使わず断片を fetch する', async () => {
      const { video } = setup(mseLoop);
      await openAndSettle();
      expect(video.getAttribute('src')).toBe('blob:fake');
      const urls = fetchMock.mock.calls.map(([u]) => String(u));
      expect(urls[0]).toContain('part=init');
      expect(urls[1]).toContain('part=0');
    });

    it('attach の後に resumeAt（media 時刻）へ seek し、seeked で完了する', async () => {
      const { video, resumeAtRef, view } = setup(mseLoop, 7);
      await openAndSettle();
      await vi.waitFor(() => expect(video.currentTime).toBe(7));
      expect(resumeAtRef.current).toBe(0);
      expect(view.result.current.reloading).toBe(true);
      act(() => video.dispatchEvent(new Event('seeked')));
      expect(view.result.current.reloading).toBe(false);
    });

    it('resumeAt が 0 なら seek せず canplay で完了する', async () => {
      const { video, view } = setup(mseLoop);
      await openAndSettle();
      expect(video.currentTime).toBe(0);
      act(() => video.dispatchEvent(new Event('canplay')));
      expect(view.result.current.reloading).toBe(false);
    });

    it('アンマウントで detach する（objectURL の解放と src の除去）', async () => {
      const { video, view } = setup(mseLoop);
      await openAndSettle();
      view.unmount();
      expect(urlApi.revokeObjectURL).toHaveBeenCalledWith('blob:fake');
      expect(video.hasAttribute('src')).toBe(false);
    });

    it('descriptor が direct に戻ると detach の後に原本の src が付く', async () => {
      const { video, view } = setup(mseLoop);
      await openAndSettle();
      view.rerender(direct);
      expect(urlApi.revokeObjectURL).toHaveBeenCalled();
      expect(video.getAttribute('src')).toBe('/v.mp4');
    });

    it('attach が終わる前に direct へ戻っても、遅れた detach が新しい src を剥がさない', async () => {
      const { video, view } = setup(mseLoop);
      view.rerender(direct);
      expect(video.getAttribute('src')).toBe('/v.mp4');
      act(() => holder.ms?.open());
      await new Promise((r) => setTimeout(r, 20));
      expect(video.getAttribute('src')).toBe('/v.mp4');
    });

    it('onFatal は引数のコールバックへ届く', async () => {
      fetchMock.mockRejectedValue(new Error('network'));
      const { handlers } = setup(mseLoop);
      act(() => holder.ms?.open());
      await vi.waitFor(() => expect(handlers.onFatal).toHaveBeenCalledWith('init'));
      expect(handlers.onFatal).toHaveBeenCalledTimes(1);
    });

    it('周回が増えたら onIteration へ届く', async () => {
      const { video, handlers } = setup(mseLoop);
      await openAndSettle();
      video.currentTime = 7;
      act(() => video.dispatchEvent(new Event('timeupdate')));
      expect(handlers.onIteration).toHaveBeenCalledWith(1);
    });
  });
});
