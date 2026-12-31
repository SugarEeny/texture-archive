import { describe, it, expect } from 'vitest';
import { missingPages, pageRangesOf, pagesOverlap } from './pageRanges';

describe('pageRangesOf', () => {
  it('続いている番号を、始まりと終わりの組にまとめる', () => {
    expect(pageRangesOf([2, 0, 1, 5])).toEqual([
      [0, 2],
      [5, 5]
    ]);
  });

  it('番号の無い 1 枚は、いちばん小さい番号の前とみなす', () => {
    expect(pageRangesOf([null, 1, 2])).toEqual([[0, 2]]);
    expect(pageRangesOf([null, 2, 3])).toEqual([[1, 3]]);
  });

  it('番号で並んでいるとは言えないものは null', () => {
    expect(pageRangesOf([null])).toBeNull();
    expect(pageRangesOf([null, 0, 1])).toBeNull();
    expect(pageRangesOf([null, null, 1])).toBeNull();
    expect(pageRangesOf([1, 1])).toBeNull();
    expect(pageRangesOf([])).toBeNull();
  });
});

describe('pagesOverlap / missingPages', () => {
  it('同じ番号があるかを見る', () => {
    expect(pagesOverlap([[0, 2]], [[3, 5]])).toBe(false);
    expect(
      pagesOverlap(
        [
          [0, 2],
          [6, 8]
        ],
        [[3, 6]]
      )
    ).toBe(true);
  });

  it('合わせたときに抜けている番号を返す。始まりは 0 か 1', () => {
    expect(missingPages([[[0, 2]], [[4, 6]]])).toEqual([[3, 3]]);
    expect(missingPages([[[3, 5]], [[1, 2]]])).toEqual([]);
    expect(missingPages([[[3, 5]]])).toEqual([[1, 2]]);
  });
});
