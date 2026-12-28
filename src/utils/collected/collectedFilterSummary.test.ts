import { describe, it, expect } from 'vitest';
import {
  statusLabel,
  sortLabel,
  sortShortLabel,
  filterChips,
  activeFilterCount,
  resetFilters,
  isDefaultFilters
} from './collectedFilterSummary';
import {
  EMPTY_COLLECTED_FILTERS,
  type CollectedListFilters
} from '../../hooks/inbox/useCollectedList';

const f = (over: Partial<CollectedListFilters> = {}): CollectedListFilters => ({
  ...EMPTY_COLLECTED_FILTERS,
  ...over
});

describe('collectedFilterSummary', () => {
  it('状態と並び順の表示名（長・短）', () => {
    expect(statusLabel('all')).toBe('すべて');
    expect(statusLabel('unlinked')).toBe('未紐付け');
    expect(statusLabel('linked')).toBe('紐付け済み');
    expect(statusLabel('broken')).toBe('壊れている');
    expect(sortLabel('collected_desc')).toBe('採録が新しい順');
    expect(sortLabel('collected_asc')).toBe('採録が古い順');
    expect(sortLabel('title_asc')).toBe('題名順');
    expect(sortShortLabel('collected_desc')).toBe('新しい順');
    expect(sortShortLabel('collected_asc')).toBe('古い順');
    expect(sortShortLabel('title_asc')).toBe('題名順');
  });

  it('チップ: 状態は all 以外なら既定の未紐付けも出し、プラットフォームは後ろに続く', () => {
    expect(filterChips(f())).toEqual(['未紐付け']);
    expect(filterChips(f({ status: 'all' }))).toEqual([]);
    expect(filterChips(f({ status: 'linked', platform: 'サイトA' }))).toEqual([
      '紐付け済み',
      'サイトA'
    ]);
    expect(filterChips(f({ status: 'all', platform: 'サイトA' }))).toEqual(['サイトA']);
  });

  it('チップ: q と sort は出さない', () => {
    expect(filterChips(f({ q: 'abc', sort: 'title_asc', status: 'all' }))).toEqual([]);
  });

  it('有効な条件の数は既定からの差分のみ（並び順・q は数えない）', () => {
    expect(activeFilterCount(f())).toBe(0);
    expect(activeFilterCount(f({ status: 'all' }))).toBe(1);
    expect(activeFilterCount(f({ platform: 'サイトA' }))).toBe(1);
    expect(activeFilterCount(f({ status: 'broken', platform: 'サイトA' }))).toBe(2);
    expect(activeFilterCount(f({ sort: 'title_asc', q: 'x' }))).toBe(0);
  });

  it('リセットは status/platform/sort を既定へ戻し q は残す', () => {
    expect(
      resetFilters(f({ status: 'broken', platform: 'サイトA', sort: 'title_asc', q: 'abc' }))
    ).toEqual({ ...EMPTY_COLLECTED_FILTERS, q: 'abc' });
  });

  it('既定値判定は platform / q / status を見る（sort は見ない）', () => {
    expect(isDefaultFilters(f())).toBe(true);
    expect(isDefaultFilters(f({ sort: 'title_asc' }))).toBe(true);
    expect(isDefaultFilters(f({ q: 'a' }))).toBe(false);
    expect(isDefaultFilters(f({ platform: 'x' }))).toBe(false);
    expect(isDefaultFilters(f({ status: 'all' }))).toBe(false);
  });
});
