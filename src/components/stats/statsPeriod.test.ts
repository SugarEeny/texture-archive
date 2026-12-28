import { describe, it, expect } from 'vitest';
import { STATS_PERIODS, resolvePeriodRange } from './statsPeriod';
import type { StatsPeriodId } from './statsPeriod';

const NOW = Date.parse('2026-08-14T12:00:00.000Z');

describe('STATS_PERIODS', () => {
  it('24時間 / 7日 / 30日 / 1年 / 全期間 をこの順で持つ', () => {
    expect(STATS_PERIODS.map((p) => p.id)).toEqual(['24h', '7d', '30d', '1y', 'all']);
    expect(STATS_PERIODS.map((p) => p.label)).toEqual(['24時間', '7日', '30日', '1年', '全期間']);
  });
});

describe('resolvePeriodRange', () => {
  it('現在時刻を終端にした期間を返す', () => {
    expect(resolvePeriodRange('24h', NOW)).toEqual({
      from: '2026-08-13T12:00:00.000Z',
      to: '2026-08-14T12:00:00.000Z'
    });
  });

  it.each<[StatsPeriodId, string]>([
    ['7d', '2026-08-07T12:00:00.000Z'],
    ['30d', '2026-07-15T12:00:00.000Z'],
    ['1y', '2025-08-14T12:00:00.000Z']
  ])('%s は %s から', (id, from) => {
    expect(resolvePeriodRange(id, NOW).from).toBe(from);
  });

  // 全期間は from/to を送らない = サーバー側の既定（全件）に委ねる。
  // 0 や 1970-01-01 を送ると「期間指定あり」として扱われてしまう
  it('全期間は from も to も持たない', () => {
    expect(resolvePeriodRange('all', NOW)).toEqual({});
  });

  it('現在時刻を省略できる', () => {
    const range = resolvePeriodRange('24h');
    expect(range.to).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(Date.parse(range.to ?? '')).toBeGreaterThan(Date.parse(range.from ?? ''));
  });
});
