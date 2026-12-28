import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WaveformPeaks } from '../../types/waveform';
import { buildPeakLevels } from '../../utils/waveformPeaks';
import {
  DEBOUNCE_MS,
  planWindow,
  resetWaveformWindowForTest,
  useWaveformWindow
} from './useWaveformWindow';
import { binResponse, makePeaksBuffer } from './waveformTestUtils';

const fetchMock = vi.fn();
const base: WaveformPeaks = { startSec: 0, bucketSec: 0.01, data: new Int8Array(2000) };
const levels = buildPeakLevels(base);

beforeEach(() => {
  vi.useFakeTimers();
  resetWaveformWindowForTest();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => binResponse(makePeaksBuffer(1000, 100)));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const flush = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 10);
  });

type Props = { startSec: number; spanSec: number; widthPx: number };
const render = (p: Props) =>
  renderHook(
    (q: Props) =>
      useWaveformWindow({
        contentId: 3,
        levels,
        view: { startSec: q.startSec, spanSec: q.spanSec },
        widthPx: q.widthPx
      }),
    { initialProps: p }
  );

describe('planWindow', () => {
  it('上限（30 秒・4096 区間）に収める', () => {
    const w = planWindow({ startSec: 100, spanSec: 20 }, 0.0001);
    expect(w.end - w.start).toBeLessThanOrEqual(30);
    expect(w.n).toBe(4096);
  });
  it('始点は 0 未満にならず、表示範囲を覆う', () => {
    const w = planWindow({ startSec: 0.1, spanSec: 2 }, 0.002);
    expect(w.start).toBe(0);
    expect(w.end).toBeGreaterThanOrEqual(2.1);
  });
});

describe('useWaveformWindow', () => {
  it('needsWindow でなければ取得せず null', async () => {
    const { result } = render({ startSec: 0, spanSec: 10, widthPx: 100 });
    await flush();
    expect(result.current).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('needsWindow ならデバウンス後に窓を取得し startSec を start にする', async () => {
    const { result } = render({ startSec: 5, spanSec: 1, widthPx: 500 });
    expect(fetchMock).not.toHaveBeenCalled();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('/api/contents/3/peaks/window?');
    expect(result.current).not.toBeNull();
    expect(result.current!.startSec).toBeCloseTo(4.75);
  });

  it('覆っていれば小さな移動では取り直さない', async () => {
    const { rerender } = render({ startSec: 5, spanSec: 1, widthPx: 500 });
    await flush();
    rerender({ startSec: 5.1, spanSec: 1, widthPx: 500 });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('デバウンス中に動くと前の要求を出さない', async () => {
    const { rerender } = render({ startSec: 5, spanSec: 1, widthPx: 500 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    rerender({ startSec: 20, spanSec: 1, widthPx: 500 });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('start=19.75');
  });

  it('一度取った窓へ戻ると LRU から返す', async () => {
    const { result, rerender } = render({ startSec: 5, spanSec: 1, widthPx: 500 });
    await flush();
    rerender({ startSec: 20, spanSec: 1, widthPx: 500 });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    rerender({ startSec: 5, spanSec: 1, widthPx: 500 });
    await act(async () => {});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current!.startSec).toBeCloseTo(4.75);
  });

  it('取得中に動くと前の要求を abort する', async () => {
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
      signal = init.signal ?? undefined;
      return new Promise(() => {});
    });
    const { rerender } = render({ startSec: 5, spanSec: 1, widthPx: 500 });
    await flush();
    expect(signal?.aborted).toBe(false);
    rerender({ startSec: 20, spanSec: 1, widthPx: 500 });
    expect(signal?.aborted).toBe(true);
  });
});
