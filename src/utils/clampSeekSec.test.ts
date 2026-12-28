import { describe, it, expect } from 'vitest';
import { clampSeekSec } from './clampSeekSec';

describe('clampSeekSec', () => {
  it('下限は 0・上限は duration − 1 フレーム', () => {
    expect(clampSeekSec(-3, 10, 25)).toBe(0);
    expect(clampSeekSec(5, 10, 25)).toBe(5);
    expect(clampSeekSec(99, 10, 25)).toBeCloseTo(10 - 1 / 25);
  });

  it('fps 不明（undefined / 0 / NaN）は 30 とみなす', () => {
    expect(clampSeekSec(99, 10, undefined)).toBeCloseTo(10 - 1 / 30);
    expect(clampSeekSec(99, 10, 0)).toBeCloseTo(10 - 1 / 30);
    expect(clampSeekSec(99, 10, NaN)).toBeCloseTo(10 - 1 / 30);
  });

  it('duration が NaN / Infinity なら上限なし', () => {
    expect(clampSeekSec(99, NaN, 30)).toBe(99);
    expect(clampSeekSec(99, Infinity, 30)).toBe(99);
  });

  it('duration が 1 フレーム未満なら 0', () => {
    expect(clampSeekSec(5, 0.01, 30)).toBe(0);
    expect(clampSeekSec(5, 0, 30)).toBe(0);
  });
});
