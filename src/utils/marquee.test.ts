import { describe, expect, it } from 'vitest';
import { MARQUEE_GAP_PX, marqueeTiming } from './marquee';

describe('marqueeTiming', () => {
  it('距離 0 以下・非有限は null', () => {
    expect(marqueeTiming(0)).toBeNull();
    expect(marqueeTiming(-5)).toBeNull();
    expect(marqueeTiming(Number.NaN)).toBeNull();
    expect(marqueeTiming(Infinity)).toBeNull();
  });

  it('一定速度（既定 40px/s）+ 停止 2 秒を 1 周とする', () => {
    const t = marqueeTiming(400);
    expect(t).not.toBeNull();
    expect(t?.durationSec).toBeCloseTo(12);
    expect(t?.pausePercent).toBeCloseTo((2 / 12) * 100);
  });

  it('速度・停止時間を指定できる', () => {
    const t = marqueeTiming(100, { speedPxPerSec: 100, pauseSec: 1 });
    expect(t?.durationSec).toBeCloseTo(2);
    expect(t?.pausePercent).toBeCloseTo(50);
  });

  it('距離が長いほど停止の割合は小さい', () => {
    const short = marqueeTiming(100);
    const long = marqueeTiming(1000);
    expect(long!.pausePercent).toBeLessThan(short!.pausePercent);
    expect(long!.durationSec).toBeGreaterThan(short!.durationSec);
  });

  it('間隔の定数は正', () => {
    expect(MARQUEE_GAP_PX).toBeGreaterThan(0);
  });
});
