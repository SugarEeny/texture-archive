import { describe, expect, it } from 'vitest';
import { formatRulerLabel, pickRulerStepMs, rulerTicks } from './waveformRuler';

describe('pickRulerStepMs', () => {
  it('ラベル間隔 minLabelPx 以上の最小の nice 値', () => {
    // 100 秒 / 1000px = 100ms/px。80px 以上 → 8000ms 以上 → 10s
    expect(pickRulerStepMs(100, 1000, 80)).toBe(10_000);
    // 1 秒 / 1000px = 1ms/px → 100ms
    expect(pickRulerStepMs(1, 1000, 80)).toBe(100);
  });
  it('両端でも範囲内', () => {
    expect(pickRulerStepMs(0.01, 1000, 80)).toBe(1);
    expect(pickRulerStepMs(1e7, 100, 80)).toBe(3_600_000);
  });
});

describe('formatRulerLabel', () => {
  it('m:ss / 小数付き / h:mm:ss', () => {
    expect(formatRulerLabel(65_000, 5000)).toBe('1:05');
    expect(formatRulerLabel(65_500, 500)).toBe('1:05.5');
    expect(formatRulerLabel(65_540, 20)).toBe('1:05.54');
    expect(formatRulerLabel(65_432, 1)).toBe('1:05.432');
    expect(formatRulerLabel(3_725_000, 5000)).toBe('1:02:05');
  });
});

describe('rulerTicks', () => {
  it('範囲内の目盛りを刻みの倍数で返す', () => {
    const t = rulerTicks({ startSec: 5, spanSec: 30 }, 600, 100);
    // 30s/600px = 50ms/px → 100px = 5s
    expect(t.map((x) => x.t)).toEqual([5, 10, 15, 20, 25, 30, 35]);
    expect(t[0].label).toBe('0:05');
  });
  it('細かい刻みでも浮動小数誤差が出ない', () => {
    const t = rulerTicks({ startSec: 0.05, spanSec: 0.5 }, 500, 50);
    expect(t.length).toBeGreaterThan(2);
    for (const x of t) expect(x.label).toMatch(/^0:00\.\d+$/);
    expect(t[1].label).toBe('0:00.10');
  });
  it('開始が 0 未満でも負の目盛りを出さない', () => {
    expect(rulerTicks({ startSec: -3, spanSec: 10 }, 500, 100)[0].t).toBe(0);
  });
});
