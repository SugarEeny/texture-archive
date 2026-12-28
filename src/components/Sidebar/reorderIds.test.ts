import { describe, it, expect } from 'vitest';
import { reorderIds } from './reorderIds';

describe('reorderIds', () => {
  it('active を over の位置へ動かした id 配列を返す', () => {
    expect(reorderIds([1, 2, 3], 1, 3)).toEqual([2, 3, 1]);
    expect(reorderIds([1, 2, 3], 3, 1)).toEqual([3, 1, 2]);
  });
  it('同じ位置なら null', () => {
    expect(reorderIds([1, 2, 3], 2, 2)).toBeNull();
  });
  it('対象外の id（他人の行）が絡むなら null', () => {
    expect(reorderIds([1, 2], 1, 9)).toBeNull();
    expect(reorderIds([1, 2], 9, 1)).toBeNull();
  });
  it('元の配列を書き換えない', () => {
    const ids = [1, 2, 3];
    reorderIds(ids, 1, 3);
    expect(ids).toEqual([1, 2, 3]);
  });
});
