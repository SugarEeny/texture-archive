// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoDescriptor } from './useVideoDescriptor';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: {
    getVideoPlayback: vi.fn()
  }
}));

const mockGetPlayback = vi.mocked(api.getVideoPlayback);

const descriptor = {
  mode: 'hls' as const,
  url: '/hls/master.m3u8',
  codec: 'h264' as const,
  height: 720,
  durationMs: 60000,
  fps: 30,
  qualities: ['original' as const],
  audioTracks: [],
  audioTrack: null
};

describe('useVideoDescriptor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPlayback.mockResolvedValue(descriptor);
  });

  it('contentId / quality を指定して getVideoPlayback を呼ぶ', async () => {
    renderHook(() => useVideoDescriptor(1, 'original'));
    await act(async () => {});
    expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: 'original', fileIndex: 0 });
  });

  it('fileIndex=2 を指定すると getVideoPlayback に fileIndex が渡される', async () => {
    renderHook(() => useVideoDescriptor(1, 'original', 2));
    await act(async () => {});
    expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: 'original', fileIndex: 2 });
  });

  it('fileIndex 省略時は fileIndex=0 がデフォルト', async () => {
    renderHook(() => useVideoDescriptor(1, 'original'));
    await act(async () => {});
    expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: 'original', fileIndex: 0 });
  });

  it('descriptor を取得して返す', async () => {
    const { result } = renderHook(() => useVideoDescriptor(1, 'original'));
    await act(async () => {});
    expect(result.current.descriptor).toEqual(descriptor);
    expect(result.current.error).toBeNull();
  });

  it('エラー時は error 文字列を返す', async () => {
    mockGetPlayback.mockRejectedValue(new Error('取得失敗'));
    const { result } = renderHook(() => useVideoDescriptor(1, 'original'));
    await act(async () => {});
    expect(result.current.descriptor).toBeNull();
    expect(result.current.error).toBe('取得失敗');
  });

  it('version を渡すと getVideoPlayback の opts に version が含まれる', async () => {
    renderHook(() => useVideoDescriptor(1, 'original', 0, '2026-01-01T00:00:00.000Z'));
    await act(async () => {});
    expect(mockGetPlayback).toHaveBeenCalledWith(1, {
      quality: 'original',
      fileIndex: 0,
      version: '2026-01-01T00:00:00.000Z'
    });
  });

  it('audioTrack=1 を渡すと getVideoPlayback の opts に audioTrack: 1 が含まれる', async () => {
    renderHook(() => useVideoDescriptor(1, 'original', 0, undefined, 1));
    await act(async () => {});
    expect(mockGetPlayback).toHaveBeenCalledWith(1, {
      quality: 'original',
      fileIndex: 0,
      audioTrack: 1
    });
  });

  it('audioTrack 省略時は opts に audioTrack を含めない', async () => {
    renderHook(() => useVideoDescriptor(1, 'original'));
    await act(async () => {});
    expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: 'original', fileIndex: 0 });
  });

  it('audioTrack だけを 0→1 に変えると再取得が走る', async () => {
    const { rerender } = renderHook(
      ({ audioTrack }) => useVideoDescriptor(1, 'original', 0, undefined, audioTrack),
      { initialProps: { audioTrack: 0 } }
    );
    await act(async () => {});
    expect(mockGetPlayback).toHaveBeenCalledTimes(1);
    rerender({ audioTrack: 1 });
    await act(async () => {});
    expect(mockGetPlayback).toHaveBeenCalledTimes(2);
    expect(mockGetPlayback).toHaveBeenLastCalledWith(1, {
      quality: 'original',
      fileIndex: 0,
      audioTrack: 1
    });
  });

  it('contentId=0（セッションなし）では getVideoPlayback を呼ばない', async () => {
    renderHook(() => useVideoDescriptor(0, 'original'));
    await act(async () => {});
    expect(mockGetPlayback).not.toHaveBeenCalled();
  });

  it('contentId=0（セッションなし）では descriptor/error が null', async () => {
    const { result } = renderHook(() => useVideoDescriptor(0, 'original'));
    await act(async () => {});
    expect(result.current.descriptor).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('セッション終了（contentId が実値→0）で descriptor が null にクリアされる', async () => {
    const { result, rerender } = renderHook(
      ({ contentId }) => useVideoDescriptor(contentId, 'original'),
      { initialProps: { contentId: 1 } }
    );
    await act(async () => {});
    expect(result.current.descriptor).toEqual(descriptor);
    rerender({ contentId: 0 });
    await act(async () => {});
    expect(result.current.descriptor).toBeNull();
  });
});
