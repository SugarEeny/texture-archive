// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoLoopSource, loopKey } from './useVideoLoopSource';
import type { VideoController } from './useVideoController';
import type { VideoClip, VideoPlaybackDescriptor, VideoQuality } from '../../types/video';
import { readMediaTime, resetMediaClockForTest, seekMediaTime } from '../../utils/mediaClock';

// A=10 / B=14 / 周期 4（media 0〜4 が原本 10〜14 の 1 周目）
const clip: VideoClip = {
  contentId: 1,
  fileName: 'c.mp4',
  startMs: 10000,
  endMs: 14000,
  periodSec: 4,
  mime: 'video/mp4',
  parts: [{ startSec: 0 }, { startSec: 2 }]
};

const descriptor: VideoPlaybackDescriptor = {
  mode: 'direct',
  url: '/v.mp4',
  codec: null,
  height: null,
  durationMs: 100000,
  fps: null,
  qualities: [] as VideoQuality[],
  audioTracks: [],
  audioTrack: null
};

function makeController(over: Partial<VideoController> = {}): VideoController {
  return {
    playing: false,
    currentTime: 0,
    duration: 0,
    muted: false,
    volume: 1,
    rate: 1,
    buffering: false,
    seeking: false,
    intendPlay: false,
    togglePlay: vi.fn(),
    seek: vi.fn(),
    seekBy: vi.fn(),
    toggleMute: vi.fn(),
    setVolume: vi.fn(),
    setRate: vi.fn(),
    ...over
  };
}

function setup(mediaTime = 0) {
  const video = document.createElement('video');
  video.currentTime = mediaTime;
  const videoRef = { current: video };
  const resumeAtRef = { current: 0 };
  const c = makeController({ currentTime: mediaTime });
  const view = renderHook(
    (p: { c: VideoController; descriptor?: VideoPlaybackDescriptor }) =>
      useVideoLoopSource({ videoRef, descriptor: p.descriptor ?? descriptor, resumeAtRef, c: p.c }),
    { initialProps: { c } as { c: VideoController; descriptor?: VideoPlaybackDescriptor } }
  );
  return { video, resumeAtRef, c, view };
}

describe('useVideoLoopSource', () => {
  beforeEach(() => resetMediaClockForTest());

  it('ループ中でなければ素通し（descriptor・c は同一参照）', () => {
    const { c, view } = setup();
    expect(view.result.current.activeLoop).toBeNull();
    expect(view.result.current.playbackDescriptor).toBe(descriptor);
    expect(view.result.current.c).toBe(c);
  });

  it('loopKey は contentId:fileName', () => {
    expect(loopKey(clip)).toBe('1:c.mp4');
  });

  describe('enterLoop / exitLoopTo', () => {
    it('enterLoop は media 時刻（srcSec - A）を resumeAt に積み、descriptor を mse-loop へ', () => {
      const { resumeAtRef, view } = setup();
      act(() => view.result.current.enterLoop(clip, 11.5));
      expect(resumeAtRef.current).toBe(1.5);
      expect(view.result.current.activeLoop).toBe(clip);
      const d = view.result.current.playbackDescriptor;
      expect(d).toMatchObject({ mode: 'mse-loop', clip });
      expect(d).not.toHaveProperty('url');
    });

    it('A より手前の srcSec は media 時刻 0 に丸める', () => {
      const { resumeAtRef, view } = setup();
      act(() => view.result.current.enterLoop(clip, 9));
      expect(resumeAtRef.current).toBe(0);
    });

    it('exitLoopTo は原本の時刻を resumeAt に積み、descriptor を原本へ戻す', () => {
      const { resumeAtRef, view } = setup();
      act(() => view.result.current.enterLoop(clip, 10));
      act(() => view.result.current.exitLoopTo(20));
      expect(resumeAtRef.current).toBe(20);
      expect(view.result.current.activeLoop).toBeNull();
      expect(view.result.current.playbackDescriptor).toBe(descriptor);
    });

    it('ループ中でなければ exitLoopTo は何もしない', () => {
      const { resumeAtRef, view } = setup();
      act(() => view.result.current.exitLoopTo(20));
      expect(resumeAtRef.current).toBe(0);
    });

    it('exitLoop は今の原本の時刻へ抜ける', () => {
      const { resumeAtRef, view } = setup(9); // media 9 = 周回 2 の 1 秒目 = 原本 11
      act(() => view.result.current.enterLoop(clip, 10));
      act(() => view.result.current.exitLoop());
      expect(resumeAtRef.current).toBe(11);
      expect(view.result.current.activeLoop).toBeNull();
    });

    it('holdPosition はループ中でなくても今の時刻を resumeAt に積む（画質・音声の切り替えで位置を保つ）', () => {
      const { resumeAtRef, view } = setup(126);
      act(() => view.result.current.holdPosition());
      expect(resumeAtRef.current).toBe(126);
    });

    it('ループ中の holdPosition は原本の時刻を積み、ループは descriptor が変わるまで抜けない', () => {
      // 先に抜けると原本への付け直しが resumeAt を使い切り、新しい画質が 0 から始まる
      const { resumeAtRef, view } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      act(() => view.result.current.holdPosition());
      expect(resumeAtRef.current).toBe(11);
      expect(view.result.current.activeLoop).toBe(clip);
      expect(view.result.current.playbackDescriptor?.mode).toBe('mse-loop');
    });

    it('descriptor が変わったらループは外れ、playbackDescriptor は新しい descriptor そのもの', () => {
      const { view, c } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      const next: VideoPlaybackDescriptor = { ...descriptor, mode: 'hls', url: '/v.m3u8' };
      view.rerender({ c, descriptor: next });
      expect(view.result.current.activeLoop).toBeNull();
      expect(view.result.current.playbackDescriptor).toBe(next);
      expect(view.result.current.c).toBe(c);
    });

    it('外れたループは、元の descriptor が戻ってきても生き返らない', () => {
      const { view, c } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      view.rerender({ c, descriptor: { ...descriptor, mode: 'hls', url: '/v.m3u8' } });
      view.rerender({ c, descriptor });
      expect(view.result.current.activeLoop).toBeNull();
      expect(view.result.current.playbackDescriptor).toBe(descriptor);
    });
  });

  describe('換算した controller', () => {
    it('currentTime は原本の時刻・duration は作品尺', () => {
      const { c, view } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      view.rerender({ c: { ...c, currentTime: 9 } });
      expect(view.result.current.c.currentTime).toBe(11);
      expect(view.result.current.c.duration).toBe(100);
    });

    it('区間内の seek は今の周回の media 時刻へ素の seek する', () => {
      const { c, view } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      act(() => view.result.current.c.seek(11.5));
      expect(c.seek).toHaveBeenCalledWith(9.5);
      expect(view.result.current.activeLoop).toBe(clip);
    });

    it('区間外の seek（クランプ前の目標値）はループを抜けてその時刻へ', () => {
      const { c, resumeAtRef, view } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      act(() => view.result.current.c.seek(20));
      expect(c.seek).not.toHaveBeenCalled();
      expect(resumeAtRef.current).toBe(20);
      expect(view.result.current.activeLoop).toBeNull();
    });

    it.each([14, 9.99])('B ちょうど / A の手前（%s）は区間外', (t) => {
      const { c, view } = setup(1);
      act(() => view.result.current.enterLoop(clip, 10));
      act(() => view.result.current.c.seek(t));
      expect(c.seek).not.toHaveBeenCalled();
      expect(view.result.current.activeLoop).toBeNull();
    });

    it('seekBy は換算した現在位置に足して seek へ正規化する', () => {
      const { c, view } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      view.rerender({ c: { ...c, currentTime: 9 } });
      act(() => view.result.current.c.seekBy(1)); // 原本 11 + 1 = 12 → media 10
      expect(c.seek).toHaveBeenCalledWith(10);
    });
  });

  describe('mediaClock', () => {
    // MSE の src（blob:）が付いている間だけ換算する。src の付け外しは useVideoPlayback の effect が
    // 担い、ループの状態とは別のタイミングで起きる（取り外しの pause・pagehide の保存が挟まる）
    const attachMse = (video: HTMLVideoElement) => video.setAttribute('src', 'blob:mse');
    const attachOriginal = (video: HTMLVideoElement) => video.setAttribute('src', '/v.mp4');

    it('ループ中で要素が MSE なら、要素の時刻の読み書きが原本の時刻になる', () => {
      const { video, view } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      attachMse(video);
      expect(readMediaTime(video)).toBe(11);
      seekMediaTime(video, 11.5);
      expect(video.currentTime).toBe(9.5);
      act(() => seekMediaTime(video, 20));
      expect(view.result.current.activeLoop).toBeNull();
    });

    it('ループを抜けた直後でも、要素がまだ MSE なら換算を続ける（取り外しの pause で周回の時刻を保存しない）', () => {
      const { video, view } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      attachMse(video);
      act(() => view.result.current.exitLoopTo(11));
      expect(readMediaTime(video)).toBe(11);
    });

    it('ループに入った直後でも、要素がまだ原本なら素通し', () => {
      const { video, view } = setup(103);
      attachOriginal(video);
      act(() => view.result.current.enterLoop(clip, 10));
      expect(readMediaTime(video)).toBe(103);
    });

    it('原本へ付け直した後は素通しで、書き込みもそのまま', () => {
      const { video, view } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      attachMse(video);
      act(() => view.result.current.exitLoopTo(11));
      attachOriginal(video);
      video.currentTime = 50;
      expect(readMediaTime(video)).toBe(50);
      seekMediaTime(video, 60);
      expect(video.currentTime).toBe(60);
    });
  });

  describe('MSE のハンドラ', () => {
    it('onFatal は原本の今の時刻へ抜け、その区間を諦め記録に入れる', () => {
      const { resumeAtRef, view } = setup(9);
      act(() => view.result.current.enterLoop(clip, 10));
      act(() => view.result.current.mseHandlers.onFatal('fetch'));
      expect(resumeAtRef.current).toBe(11);
      expect(view.result.current.activeLoop).toBeNull();
      expect(view.result.current.abandonedLoops.has(loopKey(clip))).toBe(true);
    });

    it('onIteration で loopIteration が更新され、ループに入るたび 0 へ戻る', () => {
      const { view } = setup();
      act(() => view.result.current.enterLoop(clip, 10));
      act(() => view.result.current.mseHandlers.onIteration?.(3));
      expect(view.result.current.loopIteration).toBe(3);
      act(() => view.result.current.exitLoopTo(12));
      act(() => view.result.current.enterLoop(clip, 10));
      expect(view.result.current.loopIteration).toBe(0);
    });

    it('mseHandlers は再レンダーしても同じ参照', () => {
      const { c, view } = setup();
      const first = view.result.current.mseHandlers;
      view.rerender({ c: { ...c, currentTime: 1 } });
      expect(view.result.current.mseHandlers).toBe(first);
    });
  });
});
