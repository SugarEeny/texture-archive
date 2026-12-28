import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { videoApi } from './videoApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown): Response {
  return { ok: true, json: async () => body } as Response;
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('getVideoClip', () => {
  it('start/end/fileIndex/a を投げる URL に含める', async () => {
    mockApiFetch.mockResolvedValue(
      okJson({ status: 'ready', fileName: 'x.mp4', windowStartMs: 5000, windowEndMs: 17000 })
    );

    await videoApi.getVideoClip(42, {
      fileIndex: 1,
      startMs: 7000,
      endMs: 15000,
      audioTrackIndex: 1
    });

    // クエリ名の取り違えは実機でしか出ないため、投げる URL そのものを固定する
    expect(mockApiFetch).toHaveBeenCalledWith(
      '/api/contents/42/video/clip?start=7000&end=15000&fileIndex=1&a=1'
    );
  });

  it('fileIndex=0 / audioTrackIndex 未指定はクエリに含めない（getVideoPlayback と同じ規約）', async () => {
    mockApiFetch.mockResolvedValue(okJson({ status: 'unsupported' }));

    await videoApi.getVideoClip(42, { startMs: 0, endMs: 10000 });

    expect(mockApiFetch).toHaveBeenCalledWith('/api/contents/42/video/clip?start=0&end=10000');
  });

  it('応答をそのまま返す（フロント側で窓を再計算しない）', async () => {
    const body = {
      status: 'pending',
      fileName: 'x.mp4',
      windowStartMs: 0,
      windowEndMs: 1000,
      retryAfterMs: 500
    };
    mockApiFetch.mockResolvedValue(okJson(body));

    await expect(videoApi.getVideoClip(1, { startMs: 0, endMs: 1000 })).resolves.toEqual(body);
  });

  it('失敗時は Error を投げる', async () => {
    mockApiFetch.mockResolvedValue({ ok: false, json: async () => ({}) } as Response);

    await expect(videoApi.getVideoClip(1, { startMs: 0, endMs: 1000 })).rejects.toThrow(
      '区間クリップの取得に失敗しました'
    );
  });
});

describe('getVideoClipFileUrl', () => {
  it('part=init / 断片番号を付ける', () => {
    expect(videoApi.getVideoClipFileUrl(42, 'a.mp4', 'init')).toBe(
      '/api/contents/42/video/clip/file?name=a.mp4&part=init'
    );
    expect(videoApi.getVideoClipFileUrl(42, 'a.mp4', 0)).toBe(
      '/api/contents/42/video/clip/file?name=a.mp4&part=0'
    );
  });

  it('name の URL 特殊文字をエンコードする', () => {
    expect(videoApi.getVideoClipFileUrl(1, 'a b.mp4', 'init')).toBe(
      '/api/contents/1/video/clip/file?name=a%20b.mp4&part=init'
    );
  });
});
