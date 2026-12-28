import { describe, expect, it } from 'vitest';
import { activeFilterCount, filterChips, resetFilters } from './payeeFilterSummary';

const PLATFORMS = [
  { id: 1, name: 'pixivFANBOX' },
  { id: 2, name: 'Fantia' }
];

describe('activeFilterCount', () => {
  it('プラットフォーム指定とトグル ON を数える', () => {
    expect(activeFilterCount(null, false)).toBe(0);
    expect(activeFilterCount(1, false)).toBe(1);
    expect(activeFilterCount(null, true)).toBe(1);
    expect(activeFilterCount(2, true)).toBe(2);
  });
});

describe('filterChips', () => {
  it('何も効いていなければ空', () => {
    expect(filterChips(null, false, PLATFORMS, '取り込み済みを含む')).toEqual([]);
  });
  it('プラットフォーム名 → トグルの文言の順', () => {
    expect(filterChips(2, true, PLATFORMS, '登録済みを含む')).toEqual(['Fantia', '登録済みを含む']);
    expect(filterChips(null, true, PLATFORMS, '取り込み済みを含む')).toEqual([
      '取り込み済みを含む'
    ]);
  });
  it('選択肢に無いプラットフォームのチップは出さない', () => {
    expect(filterChips(9, false, PLATFORMS, 'x')).toEqual([]);
  });
});

describe('リセット系', () => {
  const f = { platformId: 1, showRegistered: true, q: '工房' };
  it('リセットはプラットフォームとトグルを既定へ戻し検索語は残す', () => {
    expect(resetFilters(f, 'showRegistered')).toEqual({
      platformId: null,
      showRegistered: false,
      q: '工房'
    });
  });
});
