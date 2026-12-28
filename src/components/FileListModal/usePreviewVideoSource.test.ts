import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { usePreviewVideoSource } from './usePreviewVideoSource';
import type { ThumbnailSubject } from './resolveThumbnailChoice';
import type { VideoPlaybackDescriptor } from '../../types/video';

vi.mock('../../services/api', () => ({ api: { getVideoPlayback: vi.fn() } }));
import { api } from '../../services/api';

const desc = (url: string): VideoPlaybackDescriptor => ({
  mode: 'hls',
  url,
  codec: null,
  height: null,
  durationMs: null,
  fps: 24,
  qualities: [],
  audioTracks: [],
  audioTrack: null
});
const server = (fileIndex: number): ThumbnailSubject => ({
  kind: 'serverVideo',
  contentId: 7,
  fileIndex
});

let seq = 0;
const revoke = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  seq = 0;
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => `blob:v${++seq}`), revokeObjectURL: revoke });
});

describe('usePreviewVideoSource', () => {
  it('手元の動画: direct 記述子（object URL）を合成する', () => {
    const subject: ThumbnailSubject = { kind: 'file', file: new File(['x'], 'a.mp4') };
    const { result } = renderHook(() => usePreviewVideoSource(subject));
    expect(result.current.descriptor).toMatchObject({ mode: 'direct', url: 'blob:v1' });
  });

  it('切り替え・アンマウントで object URL を revoke する', () => {
    const a: ThumbnailSubject = { kind: 'file', file: new File(['x'], 'a.mp4') };
    const b: ThumbnailSubject = { kind: 'file', file: new File(['x'], 'b.mp4') };
    const { result, rerender, unmount } = renderHook(({ s }) => usePreviewVideoSource(s), {
      initialProps: { s: a }
    });
    rerender({ s: b });
    expect(revoke).toHaveBeenCalledWith('blob:v1');
    expect(result.current.descriptor?.url).toBe('blob:v2');
    unmount();
    expect(revoke).toHaveBeenCalledWith('blob:v2');
  });

  it('動画でない subject / null は descriptor null', () => {
    const img: ThumbnailSubject = { kind: 'file', file: new File(['x'], 'a.jpg') };
    expect(renderHook(() => usePreviewVideoSource(img)).result.current.descriptor).toBeNull();
    expect(renderHook(() => usePreviewVideoSource(null)).result.current.descriptor).toBeNull();
  });

  it('サーバー動画: getVideoPlayback(contentId, {fileIndex}) の結果を返す', async () => {
    vi.mocked(api.getVideoPlayback).mockResolvedValue(desc('/m.m3u8'));
    const { result } = renderHook(() => usePreviewVideoSource(server(2)));
    expect(result.current.descriptor).toBeNull();
    await waitFor(() => expect(result.current.descriptor?.url).toBe('/m.m3u8'));
    expect(api.getVideoPlayback).toHaveBeenCalledWith(7, { fileIndex: 2 });
  });

  it('選択が変わったら古い応答は捨てる', async () => {
    let resolveFirst!: (d: VideoPlaybackDescriptor) => void;
    vi.mocked(api.getVideoPlayback)
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockResolvedValueOnce(desc('/second'));
    const { result, rerender } = renderHook(({ s }) => usePreviewVideoSource(s), {
      initialProps: { s: server(0) }
    });
    rerender({ s: server(1) });
    await waitFor(() => expect(result.current.descriptor?.url).toBe('/second'));
    resolveFirst(desc('/first'));
    await Promise.resolve();
    expect(result.current.descriptor?.url).toBe('/second');
  });

  it('サーバー動画の取得失敗は error', async () => {
    vi.mocked(api.getVideoPlayback).mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => usePreviewVideoSource(server(0)));
    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.descriptor).toBeNull();
  });
});
