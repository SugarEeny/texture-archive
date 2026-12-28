import { describe, it, expect } from 'vitest';
import { toPercent, formatPercent, formatScannedAt } from './storageUsage';

describe('toPercent', () => {
  it('全体に対する割合を返す', () => {
    expect(toPercent(25, 100)).toBe(25);
  });

  it('合計が 0 でも 0 除算にならない', () => {
    // 走査直後で data が空のときにバー幅が NaN になるのを防ぐ
    expect(toPercent(0, 0)).toBe(0);
    expect(toPercent(10, 0)).toBe(0);
  });

  it('割合は 0〜100 に収める', () => {
    expect(toPercent(150, 100)).toBe(100);
    expect(toPercent(-5, 100)).toBe(0);
  });
});

describe('formatPercent', () => {
  it('整数に丸めた割合を返す', () => {
    expect(formatPercent(250, 1000)).toBe('25%');
    expect(formatPercent(1, 3)).toBe('33%');
  });

  it('合計が 0 なら 0%', () => {
    expect(formatPercent(10, 0)).toBe('0%');
  });

  it('100% を超えない', () => {
    expect(formatPercent(150, 100)).toBe('100%');
  });
});

describe('formatScannedAt', () => {
  const now = new Date('2026-08-14T12:00:00Z').getTime();

  it('1 分未満はたった今', () => {
    expect(formatScannedAt('2026-08-14T11:59:30Z', now)).toBe('たった今');
  });

  it('分単位で表す', () => {
    expect(formatScannedAt('2026-08-14T11:57:00Z', now)).toBe('3分前');
  });

  it('時間単位で表す', () => {
    expect(formatScannedAt('2026-08-14T09:00:00Z', now)).toBe('3時間前');
  });

  it('1 日以上前は日付で表す', () => {
    expect(formatScannedAt('2026-08-10T09:00:00Z', now)).toMatch(/2026/);
  });

  it('未取得なら空文字', () => {
    expect(formatScannedAt(null, now)).toBe('');
  });
});
