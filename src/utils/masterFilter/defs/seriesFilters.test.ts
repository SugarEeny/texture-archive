import { describe, it, expect } from 'vitest';
import { buildSeriesFilterDefs } from './seriesFilters';
import { applyMasterFilters, setMasterFilterValue } from '../applyMasterFilters';
import type { SeriesWithUsage } from '@/services/api';

function series(overrides: Partial<SeriesWithUsage> = {}): SeriesWithUsage {
  return {
    id: 1,
    title: 'テストシリーズ',
    usageCount: 1,
    aliases: [],
    ...overrides
  };
}

describe('buildSeriesFilterDefs', () => {
  it('別名: aliases が1件以上あれば「あり」側に一致する', () => {
    const defs = buildSeriesFilterDefs();
    const items = [series({ id: 1, aliases: ['別名'] }), series({ id: 2, aliases: [] })];
    const values = setMasterFilterValue({}, 'alias', { kind: 'presence', value: 'yes' });
    expect(applyMasterFilters(items, defs, values).map((s) => s.id)).toEqual([1]);
  });

  it('未使用のみ: usageCount === 0 の行だけ残す', () => {
    const defs = buildSeriesFilterDefs();
    const items = [series({ id: 1, usageCount: 0 }), series({ id: 2, usageCount: 3 })];
    const values = { unused: { kind: 'only' as const } };
    expect(applyMasterFilters(items, defs, values).map((s) => s.id)).toEqual([1]);
  });
});
