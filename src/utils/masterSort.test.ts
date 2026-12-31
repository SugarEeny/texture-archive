import { describe, expect, it } from 'vitest';
import { countSortChoices, favoriteSortChoices, textSortChoices } from './masterSort';

describe('masterSort', () => {
  it('文字の項目は昇順が先、件数の項目は多い順が先', () => {
    expect(textSortChoices('name', '名前')).toEqual([
      { key: 'name', dir: 'asc', label: '名前の昇順' },
      { key: 'name', dir: 'desc', label: '名前の降順' }
    ]);
    expect(countSortChoices('usageCount', '件数')).toEqual([
      { key: 'usageCount', dir: 'desc', label: '件数が多い順' },
      { key: 'usageCount', dir: 'asc', label: '件数が少ない順' }
    ]);
  });

  it('お気に入りの値は登録時刻の符号を反転したものなので、昇順が新しい順', () => {
    expect(favoriteSortChoices.map(({ dir, label }) => [dir, label])).toEqual([
      ['asc', 'お気に入りが新しい順'],
      ['desc', 'お気に入りが古い順']
    ]);
  });
});
