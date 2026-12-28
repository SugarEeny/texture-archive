import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { usePreviewVideoTransport, initialFrameMs } from './usePreviewVideoTransport';
import type { ThumbnailSubject } from './resolveThumbnailChoice';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({ api: { getVideoPlayback: vi.fn() } }));

/** jsdom の <video> は再生系が未実装なので、currentTime / duration / pause だけ差し替える */
function fakeVideo(duration: number, readyState = 0) {
  const v = document.createElement('video');
  let t = 0;
  Object.defineProperty(v, 'currentTime', { get: () => t, set: (x: number) => (t = x) });
  Object.defineProperty(v, 'duration', { get: () => duration });
  Object.defineProperty(v, 'readyState', { get: () => readyState });
  v.pause = vi.fn();
  v.load = vi.fn();
  return v;
}

const subject: ThumbnailSubject = { kind: 'file', file: new File(['x'], 'a.mp4') };

function setup(duration = 100, readyState = 0) {
  const video = fakeVideo(duration, readyState);
  const ref = { current: video };
  const hook = renderHook(() => usePreviewVideoTransport(subject, ref));
  return { video, ...hook };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:v'), revokeObjectURL: vi.fn() });
});

describe('initialFrameMs', () => {
  it('長さの半分にクランプ・長さ不明はそのまま', () => {
    expect(initialFrameMs(3000, 100)).toBe(3000);
    expect(initialFrameMs(3000, 4)).toBe(2000);
    expect(initialFrameMs(3000, 0)).toBe(3000);
    expect(initialFrameMs(3000, NaN)).toBe(3000);
  });
});

describe('usePreviewVideoTransport', () => {
  it('direct 記述子を video に接続する', () => {
    const { video } = setup();
    expect(video.getAttribute('src')).toBe('blob:v');
  });

  it('読み込み後、サムネ位置の設定（既定 3 秒）へ移す。短尺は半分', () => {
    const { video } = setup(100);
    act(() => void video.dispatchEvent(new Event('loadedmetadata')));
    expect(video.currentTime).toBe(3);

    const short = setup(4);
    act(() => void short.video.dispatchEvent(new Event('loadedmetadata')));
    expect(short.video.currentTime).toBe(2);
  });

  it('既に読み込み済み（readyState>=1）ならすぐ移す', () => {
    const { video } = setup(100, 1);
    expect(video.currentTime).toBe(3);
  });

  it('step: 一時停止して動かし、0 未満・duration 超にしない', () => {
    const { video, result } = setup(10);
    video.currentTime = 1;
    act(() => result.current.step(-5));
    expect(video.currentTime).toBe(0);
    expect(video.pause).toHaveBeenCalled();
    video.currentTime = 9.5;
    act(() => result.current.step(60));
    expect(video.currentTime).toBeCloseTo(10 - 1 / 30);
  });

  it('seekTo: 範囲にクランプ', () => {
    const { video, result } = setup(10);
    act(() => result.current.seekTo(-3));
    expect(video.currentTime).toBe(0);
    act(() => result.current.seekTo(99));
    // 長さちょうどは HLS で止まるので 1 フレーム手前
    expect(video.currentTime).toBeCloseTo(10 - 1 / 30);
  });

  it('時刻入力: 打っている間は下書き・Enter 相当の確定で parseSeekTimeInput → seek', () => {
    const { video, result } = setup(300);
    expect(result.current.seekText).toBe('0:00.00');
    act(() => result.current.setSeekText('1:30'));
    expect(result.current.seekText).toBe('1:30');
    act(() => result.current.commitSeekText());
    expect(video.currentTime).toBe(90);
    expect(result.current.seekText).not.toBe('1:30');
  });

  it('時刻入力: 秒だけ（"90"）も通り、不正な入力は動かさず下書きを捨てる', () => {
    const { video, result } = setup(300);
    act(() => result.current.setSeekText('90'));
    act(() => result.current.commitSeekText());
    expect(video.currentTime).toBe(90);
    act(() => result.current.setSeekText('abc'));
    act(() => result.current.commitSeekText());
    expect(video.currentTime).toBe(90);
    expect(result.current.seekText).toBe('1:30.00');
  });

  it('音量を変えてもビューアーの音量ストアへ保存しない', () => {
    const { video } = setup();
    video.volume = 0.3;
    act(() => void video.dispatchEvent(new Event('volumechange')));
    expect(sessionStorage.getItem('ta:video:volume')).toBeNull();
    expect(localStorage.getItem('ta:video:volume')).toBeNull();
  });

  it('steps は記述子の fps（direct は無いので 30）から作る', () => {
    const { result } = setup();
    expect(result.current.steps).toHaveLength(8);
    expect(result.current.steps[4].deltaSec).toBeCloseTo(1 / 30);
  });

  it('fpsRef に記述子の fps を書き、アンマウントで null に戻す', async () => {
    vi.mocked(api.getVideoPlayback).mockResolvedValue({
      mode: 'direct',
      url: '/m.mp4',
      codec: null,
      height: null,
      durationMs: null,
      fps: 24,
      qualities: [],
      audioTracks: [],
      audioTrack: null
    });
    const ref = { current: fakeVideo(10) };
    const fpsRef = { current: null as number | null };
    const server: ThumbnailSubject = { kind: 'serverVideo', contentId: 1, fileIndex: 0 };
    const { unmount } = renderHook(() => usePreviewVideoTransport(server, ref, fpsRef));
    await waitFor(() => expect(fpsRef.current).toBe(24));
    unmount();
    expect(fpsRef.current).toBeNull();
  });
});
