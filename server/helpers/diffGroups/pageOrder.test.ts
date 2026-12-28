import { describe, it, expect } from 'vitest';
import { comparePageOrder, pageKeyString } from './pageOrder';

const page = (memberIndex: number, fileIndex: number, entryIndex: number | null) => ({
  memberIndex,
  fileIndex,
  entryIndex
});

describe('comparePageOrder', () => {
  it('memberIndex → fileIndex → entryIndex の辞書順に並ぶ', () => {
    const shuffled = [page(1, 0, 0), page(0, 1, 0), page(0, 0, 5), page(0, 0, 2)];
    const sorted = [...shuffled].sort(comparePageOrder);
    expect(sorted).toEqual([page(0, 0, 2), page(0, 0, 5), page(0, 1, 0), page(1, 0, 0)]);
  });

  // image 種別は entryIndex が null。同じ fileIndex の中では cbz のエントリより前に来る
  it('entryIndex が null のページは -1 として扱う', () => {
    expect(comparePageOrder(page(0, 0, null), page(0, 0, 0))).toBeLessThan(0);
    expect(comparePageOrder(page(0, 0, null), page(0, 0, null))).toBe(0);
  });
});

describe('pageKeyString', () => {
  it('contentId / fileIndex / entryIndex を 1 本の鍵にし、null は -1 になる', () => {
    expect(pageKeyString({ contentId: 7, fileIndex: 0, entryIndex: 3 })).toBe('7:0:3');
    expect(pageKeyString({ contentId: 7, fileIndex: 2, entryIndex: null })).toBe('7:2:-1');
  });
});
