import { describe, expect, it } from 'vitest';
import { formatScoreRange, isScoreInRange, nextScoreRange } from './scoreRange';

const none = { min: null, max: null };

describe('nextScoreRange', () => {
  it('範囲なしから 1 点を選ぶ', () => {
    expect(nextScoreRange(none, 3)).toEqual({ min: 3, max: 3 });
  });
  it('1 点で同じ値を押すと解除', () => {
    expect(nextScoreRange({ min: 3, max: 3 }, 3)).toEqual(none);
  });
  it('1 点より小さい値 / 大きい値で範囲に広がる', () => {
    expect(nextScoreRange({ min: 3, max: 3 }, 1)).toEqual({ min: 1, max: 3 });
    expect(nextScoreRange({ min: 3, max: 3 }, 5)).toEqual({ min: 3, max: 5 });
  });
  it('幅のある範囲・片端だけ・壊れた値は押した値の 1 点へ', () => {
    expect(nextScoreRange({ min: 1, max: 4 }, 2)).toEqual({ min: 2, max: 2 });
    expect(nextScoreRange({ min: 2, max: null }, 4)).toEqual({ min: 4, max: 4 });
    expect(nextScoreRange({ min: null, max: 2 }, 4)).toEqual({ min: 4, max: 4 });
    expect(nextScoreRange({ min: 4, max: 2 }, 3)).toEqual({ min: 3, max: 3 });
  });
});

describe('isScoreInRange', () => {
  it('両方 null は false', () => {
    expect(isScoreInRange(none, 3)).toBe(false);
  });
  it('両端を含む', () => {
    const r = { min: 2, max: 4 };
    expect([1, 2, 3, 4, 5].map((v) => isScoreInRange(r, v))).toEqual([
      false,
      true,
      true,
      true,
      false
    ]);
  });
  it('null の端は 0 / 5 扱い', () => {
    expect(isScoreInRange({ min: 3, max: null }, 5)).toBe(true);
    expect(isScoreInRange({ min: 3, max: null }, 2)).toBe(false);
    expect(isScoreInRange({ min: null, max: 3 }, 0)).toBe(true);
    expect(isScoreInRange({ min: null, max: 3 }, 4)).toBe(false);
  });
});

describe('formatScoreRange', () => {
  it('各形', () => {
    expect(formatScoreRange({ min: 3, max: 3 })).toBe('3');
    expect(formatScoreRange({ min: 2, max: 4 })).toBe('2 〜 4');
    expect(formatScoreRange({ min: 2, max: null })).toBe('2 以上');
    expect(formatScoreRange({ min: null, max: 4 })).toBe('4 以下');
    expect(formatScoreRange(none)).toBeNull();
  });
});
