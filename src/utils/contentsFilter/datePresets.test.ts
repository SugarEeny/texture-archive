import { describe, expect, it } from 'vitest';
import {
  datePresetRange,
  DATE_PRESETS,
  isDatePreset,
  lastNDaysRange,
  todayParts
} from './datePresets';

const t = (year: number, month: number, day: number) => ({ year, month, day });

describe('datePresetRange 暦の期間', () => {
  it('今月（1 月・12 月）', () => {
    expect(datePresetRange('thisMonth', t(2025, 1, 15))).toEqual({
      from: '2025-01-01',
      to: '2025-01-31'
    });
    expect(datePresetRange('thisMonth', t(2025, 12, 3))).toEqual({
      from: '2025-12-01',
      to: '2025-12-31'
    });
  });
  it('今月の末日（2 月うるう年 / 平年・30 日の月）', () => {
    expect(datePresetRange('thisMonth', t(2024, 2, 1)).to).toBe('2024-02-29');
    expect(datePresetRange('thisMonth', t(2025, 2, 1)).to).toBe('2025-02-28');
    expect(datePresetRange('thisMonth', t(2100, 2, 1)).to).toBe('2100-02-28');
    expect(datePresetRange('thisMonth', t(2000, 2, 1)).to).toBe('2000-02-29');
    expect(datePresetRange('thisMonth', t(2025, 4, 1)).to).toBe('2025-04-30');
  });
  it('先月（年またぎ・月末日）', () => {
    expect(datePresetRange('lastMonth', t(2026, 11, 24))).toEqual({
      from: '2026-10-01',
      to: '2026-10-31'
    });
    expect(datePresetRange('lastMonth', t(2026, 1, 5))).toEqual({
      from: '2025-12-01',
      to: '2025-12-31'
    });
    expect(datePresetRange('lastMonth', t(2024, 3, 31))).toEqual({
      from: '2024-02-01',
      to: '2024-02-29'
    });
  });
  it('今年・昨年', () => {
    expect(datePresetRange('thisYear', t(2025, 6, 1))).toEqual({
      from: '2025-01-01',
      to: '2025-12-31'
    });
    expect(datePresetRange('lastYear', t(2025, 1, 1))).toEqual({
      from: '2024-01-01',
      to: '2024-12-31'
    });
  });
});

describe('datePresetRange 直近', () => {
  it('直近 7 日は今日を含む 7 日', () => {
    expect(datePresetRange('last7d', t(2026, 11, 24))).toEqual({
      from: '2026-11-18',
      to: '2026-11-24'
    });
  });
  it('月・年をまたぐ', () => {
    expect(datePresetRange('last7d', t(2026, 1, 3))).toEqual({
      from: '2025-12-28',
      to: '2026-01-03'
    });
    expect(datePresetRange('last30d', t(2026, 11, 24))).toEqual({
      from: '2026-10-26',
      to: '2026-11-24'
    });
    expect(datePresetRange('last90d', t(2026, 11, 24))).toEqual({
      from: '2026-08-27',
      to: '2026-11-24'
    });
  });
  it('うるう日をまたぐ', () => {
    expect(datePresetRange('last7d', t(2024, 3, 2))).toEqual({
      from: '2024-02-25',
      to: '2024-03-02'
    });
  });
  it('直近 1 年は 1 年前の翌日から今日', () => {
    expect(datePresetRange('last1y', t(2026, 11, 24))).toEqual({
      from: '2025-11-25',
      to: '2026-11-24'
    });
  });
  it('直近 1 年: 2/29 起点・うるう年をまたぐ端', () => {
    expect(datePresetRange('last1y', t(2024, 2, 29))).toEqual({
      from: '2023-03-01',
      to: '2024-02-29'
    });
    expect(datePresetRange('last1y', t(2025, 2, 28))).toEqual({
      from: '2024-02-29',
      to: '2025-02-28'
    });
    expect(datePresetRange('last1y', t(2025, 3, 1))).toEqual({
      from: '2024-03-02',
      to: '2025-03-01'
    });
    expect(datePresetRange('last1y', t(2024, 3, 1))).toEqual({
      from: '2023-03-02',
      to: '2024-03-01'
    });
  });
});

describe('DATE_PRESETS / isDatePreset', () => {
  it('順序とラベル', () => {
    expect(DATE_PRESETS.map((p) => p.value)).toEqual([
      'thisMonth',
      'lastMonth',
      'thisYear',
      'lastYear',
      'last7d',
      'last30d',
      'last90d',
      'last1y'
    ]);
    expect(DATE_PRESETS.map((p) => p.label)).toEqual([
      '今月',
      '先月',
      '今年',
      '昨年',
      '直近 7 日',
      '直近 30 日',
      '直近 90 日',
      '直近 1 年'
    ]);
  });
  it('isDatePreset', () => {
    expect(isDatePreset('last7d')).toBe(true);
    expect(isDatePreset('foo')).toBe(false);
    expect(isDatePreset(null)).toBe(false);
    expect(isDatePreset('toString')).toBe(false);
  });
});

describe('todayParts', () => {
  it('端末ローカルの年月日（month は 1 始まり）', () => {
    expect(todayParts(new Date(2025, 0, 15, 12))).toEqual(t(2025, 1, 15));
    expect(todayParts(new Date(2025, 11, 31, 23, 59))).toEqual(t(2025, 12, 31));
  });
  it('UTC では前日でもローカル日付を採る', () => {
    const d = new Date(2025, 2, 1, 0, 30);
    expect(todayParts(d)).toEqual(t(d.getFullYear(), d.getMonth() + 1, d.getDate()));
    expect(todayParts(d).month).toBe(3);
  });
});

describe('lastNDaysRange 今日を含む n 日間', () => {
  it('n=1 は今日だけ', () => {
    expect(lastNDaysRange(t(2026, 12, 13), 1)).toEqual({ from: '2026-12-13', to: '2026-12-13' });
  });
  it('月・年をまたぐ', () => {
    expect(lastNDaysRange(t(2026, 1, 3), 7)).toEqual({ from: '2025-12-28', to: '2026-01-03' });
  });
  it('直近 7 日のプリセットと同じ期間', () => {
    expect(lastNDaysRange(t(2026, 3, 1), 7)).toEqual(datePresetRange('last7d', t(2026, 3, 1)));
  });
});
