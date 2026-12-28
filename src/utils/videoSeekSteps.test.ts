import { describe, it, expect } from 'vitest';
import { videoSeekSteps } from './videoSeekSteps';

describe('videoSeekSteps', () => {
  it('ラベルの並びは -60s … -1f +1f … +60s の 8 個', () => {
    expect(videoSeekSteps().map((s) => s.label)).toEqual([
      '-60s',
      '-10s',
      '-1s',
      '-1f',
      '+1f',
      '+1s',
      '+10s',
      '+60s'
    ]);
  });
  it('秒の差は ±60/10/1', () => {
    const d = videoSeekSteps().map((s) => s.deltaSec);
    expect([d[0], d[1], d[2], d[5], d[6], d[7]]).toEqual([-60, -10, -1, 1, 10, 60]);
  });
  it('fps 未指定は 30 → 1 フレーム = 1/30 秒', () => {
    const s = videoSeekSteps();
    expect(s[4].deltaSec).toBeCloseTo(1 / 30);
    expect(s[3].deltaSec).toBeCloseTo(-1 / 30);
  });
  it('fps 24 なら 1/24 秒', () => {
    expect(videoSeekSteps(24)[4].deltaSec).toBeCloseTo(1 / 24);
  });
  it('fps が 0 / NaN / 負 / null は 30 に戻す', () => {
    for (const fps of [0, NaN, -5, null]) {
      expect(videoSeekSteps(fps)[4].deltaSec).toBeCloseTo(1 / 30);
    }
  });
});
