import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import {
  getExactFrameUrl,
  getLoopSeamUrl,
  getPeaks,
  getPeaksFile,
  getPeaksWindow
} from './waveformApi';

const mock = vi.mocked(apiFetch);
beforeEach(() => {
  mock.mockReset();
});

describe('waveformApi', () => {
  it('getPeaks は 0 のインデックスを省略する', async () => {
    mock.mockResolvedValue({ ok: true, json: async () => ({ status: 'pending' }) } as Response);
    await getPeaks(4, {});
    expect(mock.mock.calls[0][0]).toBe('/api/contents/4/peaks');
    await getPeaks(4, { fileIndex: 1, audioIndex: 2 });
    expect(mock.mock.calls[1][0]).toBe('/api/contents/4/peaks?fileIndex=1&audioIndex=2');
  });
  it('getPeaksWindow は start/end/n を付ける', async () => {
    mock.mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) } as Response);
    await getPeaksWindow(4, { start: 1.5, end: 3, n: 100 });
    expect(mock.mock.calls[0][0]).toBe('/api/contents/4/peaks/window?start=1.5&end=3&n=100');
  });
  it('失敗は Error', async () => {
    mock.mockResolvedValue({ ok: false } as Response);
    await expect(getPeaks(1, {})).rejects.toThrow();
    await expect(getPeaksFile(1, 'a')).rejects.toThrow();
    await expect(getPeaksWindow(1, { start: 0, end: 1, n: 1 })).rejects.toThrow();
  });

  it('getExactFrameUrl は fileIndex / t(ms) / side / v をこの順に付ける', () => {
    expect(getExactFrameUrl(4, { fileIndex: 2, tMs: 83456.4, side: 'before', v: 'abc' })).toBe(
      '/api/contents/4/video/frame/exact?fileIndex=2&t=83456&side=before&v=abc'
    );
  });
  it('getExactFrameUrl は fileIndex 省略で 0、v 省略で付けない', () => {
    expect(getExactFrameUrl(4, { tMs: 1000, side: 'at' })).toBe(
      '/api/contents/4/video/frame/exact?fileIndex=0&t=1000&side=at'
    );
  });

  it('getLoopSeamUrl は fileIndex / audioIndex / a / b(ms) を付ける。audioIndex 省略なら付けない', () => {
    expect(getLoopSeamUrl(4, { fileIndex: 1, audioIndex: 2, aMs: 1000.4, bMs: 9000 })).toBe(
      '/api/contents/4/loop-seam?fileIndex=1&audioIndex=2&a=1000&b=9000'
    );
    expect(getLoopSeamUrl(4, { fileIndex: 0, aMs: 10, bMs: 20 })).toBe(
      '/api/contents/4/loop-seam?fileIndex=0&a=10&b=20'
    );
  });
});
