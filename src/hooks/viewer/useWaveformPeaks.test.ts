import { renderHook, waitFor, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWaveformPeaksForTest, useWaveformPeaks } from './useWaveformPeaks';
import { binResponse, jsonResponse, makePeaksBuffer } from './waveformTestUtils';

const fetchMock = vi.fn();

beforeEach(() => {
  resetWaveformPeaksForTest();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function urls(): string[] {
  return fetchMock.mock.calls.map((c) => String(c[0]));
}

describe('useWaveformPeaks', () => {
  it('ready で file を取得し、復号して縮小段を作る', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('/peaks/file')
        ? binResponse(makePeaksBuffer(10_000, 1000))
        : jsonResponse({ status: 'ready', name: 'a b.peaks', bucketSec: 0.01, count: 1000 })
    );
    const { result } = renderHook(() => useWaveformPeaks(7, 1, 2));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    if (result.current.status !== 'ready') throw new Error();
    expect(result.current.levels.length).toBeGreaterThan(1);
    expect(result.current.duration).toBeCloseTo(10);
    expect(urls()[0]).toBe('/api/contents/7/peaks?fileIndex=1&audioIndex=2');
    expect(urls()[1]).toBe('/api/contents/7/peaks/file?name=a%20b.peaks');
  });

  it('pending は retryAfterMs で再取得し、ready になる', async () => {
    vi.useFakeTimers();
    let calls = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/peaks/file')) return binResponse(makePeaksBuffer(10_000, 10));
      calls++;
      return calls === 1
        ? jsonResponse({ status: 'pending', retryAfterMs: 500 })
        : jsonResponse({ status: 'ready', name: 'x.peaks', bucketSec: 0.01, count: 10 });
    });
    const { result } = renderHook(() => useWaveformPeaks(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.status).toBe('pending');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(result.current.status).toBe('ready');
  });

  it('unsupported / failed / HTTP エラー', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'unsupported' }));
    const a = renderHook(() => useWaveformPeaks(1));
    await waitFor(() => expect(a.result.current.status).toBe('unsupported'));

    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'failed' }));
    const b = renderHook(() => useWaveformPeaks(2));
    await waitFor(() => expect(b.result.current.status).toBe('failed'));

    fetchMock.mockResolvedValueOnce(jsonResponse({}, 500));
    const c = renderHook(() => useWaveformPeaks(3));
    await waitFor(() => expect(c.result.current.status).toBe('failed'));
  });

  it('同じキーの同時取得は 1 本に束ねる', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ status: 'unsupported' }));
    const a = renderHook(() => useWaveformPeaks(5));
    const b = renderHook(() => useWaveformPeaks(5));
    await waitFor(() => expect(a.result.current.status).toBe('unsupported'));
    await waitFor(() => expect(b.result.current.status).toBe('unsupported'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('アンマウントで中止する（ポーリングが止まる）', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(jsonResponse({ status: 'pending', retryAfterMs: 500 }));
    const { unmount } = renderHook(() => useWaveformPeaks(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('キーが変わると loading に戻り、新しいキーで取り直す', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ status: 'unsupported' }));
    const { result, rerender } = renderHook(({ id }) => useWaveformPeaks(id), {
      initialProps: { id: 1 }
    });
    await waitFor(() => expect(result.current.status).toBe('unsupported'));
    rerender({ id: 2 });
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('unsupported'));
    expect(urls()).toEqual(['/api/contents/1/peaks', '/api/contents/2/peaks']);
  });
});
