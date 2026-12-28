import { describe, expect, it } from 'vitest';
import { resolveDatePresetParams } from './resolveDatePresets';

const today = { year: 2026, month: 11, day: 24 };

describe('resolveDatePresetParams', () => {
  it('印があれば from/to をその日の日付へ直す（URL の from/to は無視）', () => {
    expect(resolveDatePresetParams('last7d', '2020-01-01', '2020-02-01', today)).toEqual({
      preset: 'last7d',
      from: '2026-11-18',
      to: '2026-11-24'
    });
  });
  it('印が無ければ from/to をそのまま使う', () => {
    expect(resolveDatePresetParams(null, '2024-01-01', null, today)).toEqual({
      preset: null,
      from: '2024-01-01',
      to: null
    });
  });
  it('未知の印は無視して from/to を使う', () => {
    expect(resolveDatePresetParams('nope', '2024-01-01', '2024-02-01', today)).toEqual({
      preset: null,
      from: '2024-01-01',
      to: '2024-02-01'
    });
  });
});
