import { describe, it, expect } from 'vitest';
import { trackRangePercents } from './audioTrackRange';

describe('trackRangePercents', () => {
  it('範囲を長さに対する % にする', () => {
    expect(trackRangePercents(25_000, 50_000, 100_000, 75_000)).toEqual({
      startPct: 25,
      widthPct: 25,
      playheadPct: 75
    });
  });

  it('点（終了なし）は幅 0', () => {
    expect(trackRangePercents(10_000, null, 100_000, null)).toEqual({
      startPct: 10,
      widthPct: 0,
      playheadPct: null
    });
  });

  it('長さを超える範囲は端で切る', () => {
    const r = trackRangePercents(90_000, 150_000, 100_000, 120_000);
    expect(r).toEqual({ startPct: 90, widthPct: 10, playheadPct: 100 });
  });

  it('負の値は 0 に切り詰める', () => {
    expect(trackRangePercents(-5, null, 100, -1)).toEqual({
      startPct: 0,
      widthPct: 0,
      playheadPct: 0
    });
  });

  it('長さが null / 0 / 負なら null', () => {
    expect(trackRangePercents(0, null, null, null)).toBeNull();
    expect(trackRangePercents(0, null, 0, null)).toBeNull();
    expect(trackRangePercents(0, null, -1, null)).toBeNull();
  });
});
