import { describe, it, expect } from 'vitest';
import { formatTime, formatClock, formatTimePrecise } from './formatTime';

describe('formatTime', () => {
  it('0 秒は 0:00', () => {
    expect(formatTime(0)).toBe('0:00');
  });
  it('65 秒は 1:05', () => {
    expect(formatTime(65)).toBe('1:05');
  });
  it('1時間以上は h:mm:ss（3661 → 1:01:01）', () => {
    expect(formatTime(3661)).toBe('1:01:01');
  });
  it('端数は切り捨て（9.9 → 0:09）', () => {
    expect(formatTime(9.9)).toBe('0:09');
  });
  it('不正値・負数は 0:00', () => {
    expect(formatTime(NaN)).toBe('0:00');
    expect(formatTime(-5)).toBe('0:00');
    expect(formatTime(Infinity)).toBe('0:00');
  });
});

describe('formatClock', () => {
  it('24時制のゼロ埋め HH:mm', () => {
    expect(formatClock(new Date(2026, 6, 14, 9, 5))).toBe('09:05');
    expect(formatClock(new Date(2026, 6, 14, 23, 59))).toBe('23:59');
  });

  it('0時台は 00:xx', () => {
    expect(formatClock(new Date(2026, 6, 14, 0, 0))).toBe('00:00');
  });

  it('秒は表示に含めない', () => {
    expect(formatClock(new Date(2026, 6, 14, 12, 34, 56))).toBe('12:34');
  });
});

describe('formatTimePrecise', () => {
  it('0 → 0:00.00', () => expect(formatTimePrecise(0)).toBe('0:00.00'));
  it('754.56 → 12:34.56', () => expect(formatTimePrecise(754.56)).toBe('12:34.56'));
  it('1時間以上は h:mm:ss.cc（3723.45 → 1:02:03.45）', () => {
    expect(formatTimePrecise(3723.45)).toBe('1:02:03.45');
  });
  it('小数の浮動誤差があっても 12.34 → 0:12.34', () => {
    expect(formatTimePrecise(12.34)).toBe('0:12.34');
  });
  it('1/100 秒未満は四捨五入し、繰り上がりは秒・分へ伝わる（59.999 → 1:00.00）', () => {
    expect(formatTimePrecise(59.999)).toBe('1:00.00');
  });
  it('負数・NaN・Infinity は 0:00.00', () => {
    expect(formatTimePrecise(-1)).toBe('0:00.00');
    expect(formatTimePrecise(NaN)).toBe('0:00.00');
    expect(formatTimePrecise(Infinity)).toBe('0:00.00');
  });
});
