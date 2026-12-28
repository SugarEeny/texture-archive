import { describe, expect, it } from 'vitest';
import { mergeCollectedPages } from './mergeCollectedPages';

const row = (id: number, v = '') => ({ id, v });

describe('mergeCollectedPages', () => {
  it('ページを順序を保って連結する', () => {
    expect(mergeCollectedPages([[row(1), row(2)], [row(3)]]).map((r) => r.id)).toEqual([1, 2, 3]);
  });
  it('ページ境界のずれで重複した id は先に現れた方を残す', () => {
    const merged = mergeCollectedPages([
      [row(1), row(2, 'a')],
      [row(2, 'b'), row(3)]
    ]);
    expect(merged).toEqual([row(1), row(2, 'a'), row(3)]);
  });
  it('空は空', () => {
    expect(mergeCollectedPages([])).toEqual([]);
    expect(mergeCollectedPages([[], []])).toEqual([]);
  });
});
