import { describe, it, expect } from 'vitest';
import { sortTagsByOrder } from './tagOrder';

const tag = (id: number, name: string, usageCount: number) => ({ id, name, usageCount });

const tags = [tag(1, 'さくら', 3), tag(2, 'もみじ', 9), tag(3, 'あじさい', 3), tag(4, 'つばき', 0)];
const names = (list: readonly { name: string }[]) => list.map((t) => t.name);

describe('sortTagsByOrder', () => {
  it('使用件数の多い順。同じ件数は名前順', () => {
    expect(names(sortTagsByOrder(tags, 'usage'))).toEqual([
      'もみじ',
      'あじさい',
      'さくら',
      'つばき'
    ]);
  });

  it('名前順。同じ名前は先に登録した方が上', () => {
    const list = [...tags, tag(6, 'さくら', 50), tag(5, 'さくら', 0)];
    expect(sortTagsByOrder(list, 'name').map((t) => t.id)).toEqual([3, 1, 5, 6, 4, 2]);
  });

  it('新しく登録した順', () => {
    expect(names(sortTagsByOrder(tags, 'newest'))).toEqual([
      'つばき',
      'あじさい',
      'もみじ',
      'さくら'
    ]);
  });

  it('元の配列は並べ替えない', () => {
    sortTagsByOrder(tags, 'newest');
    expect(tags.map((t) => t.id)).toEqual([1, 2, 3, 4]);
  });
});
