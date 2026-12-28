import { describe, it, expect } from 'vitest';
import {
  SWEEP_START_PX,
  pageFromElement,
  pagesBetween,
  rangeOf,
  rangeDiff
} from './sweepSelection';

describe('pagesBetween', () => {
  it('a === b なら [a] を返す', () => {
    expect(pagesBetween(3, 3)).toEqual([3]);
  });

  it('a < b なら昇順の連番を返す', () => {
    expect(pagesBetween(3, 6)).toEqual([3, 4, 5, 6]);
  });

  it('a > b でも常に昇順で返す', () => {
    expect(pagesBetween(6, 3)).toEqual([3, 4, 5, 6]);
  });
});

describe('pageFromElement', () => {
  it('null を渡すと null を返す', () => {
    expect(pageFromElement(null)).toBeNull();
  });

  it('img から祖先の button の data-page まで遡って読む', () => {
    const button = document.createElement('button');
    button.setAttribute('data-page', '5');
    const img = document.createElement('img');
    button.appendChild(img);
    expect(pageFromElement(img)).toBe(5);
  });

  it('data-page を持つ祖先が無い木では null を返す', () => {
    const div = document.createElement('div');
    const span = document.createElement('span');
    div.appendChild(span);
    expect(pageFromElement(span)).toBeNull();
  });

  it('data-page が数値でない（"abc"）、または 1 未満（"0"）なら null を返す', () => {
    const nonNumeric = document.createElement('button');
    nonNumeric.setAttribute('data-page', 'abc');
    expect(pageFromElement(nonNumeric)).toBeNull();

    const zero = document.createElement('button');
    zero.setAttribute('data-page', '0');
    expect(pageFromElement(zero)).toBeNull();
  });
});

describe('SWEEP_START_PX', () => {
  it('4 である', () => {
    expect(SWEEP_START_PX).toBe(4);
  });
});

describe('rangeOf', () => {
  it('anchor < current は {lo: anchor, hi: current}', () => {
    expect(rangeOf(2, 5)).toEqual({ lo: 2, hi: 5 });
  });

  it('anchor > current でも昇順の範囲になる', () => {
    expect(rangeOf(5, 2)).toEqual({ lo: 2, hi: 5 });
  });

  it('anchor === current は 1 ページ幅', () => {
    expect(rangeOf(3, 3)).toEqual({ lo: 3, hi: 3 });
  });
});

describe('rangeDiff', () => {
  it('prev が null なら next 全体が entering、leaving は空', () => {
    expect(rangeDiff(null, { lo: 2, hi: 4 })).toEqual({ entering: [2, 3, 4], leaving: [] });
  });

  it('伸びた分だけ entering', () => {
    expect(rangeDiff({ lo: 1, hi: 3 }, { lo: 1, hi: 5 })).toEqual({
      entering: [4, 5],
      leaving: []
    });
  });

  it('縮んだ分だけ leaving', () => {
    expect(rangeDiff({ lo: 1, hi: 5 }, { lo: 1, hi: 3 })).toEqual({
      entering: [],
      leaving: [4, 5]
    });
  });

  it('アンカーを越える（{5,7} → {3,5}）と entering=[3,4]・leaving=[6,7]', () => {
    expect(rangeDiff({ lo: 5, hi: 7 }, { lo: 3, hi: 5 })).toEqual({
      entering: [3, 4],
      leaving: [6, 7]
    });
  });

  it('同じ範囲なら entering・leaving とも空', () => {
    expect(rangeDiff({ lo: 2, hi: 4 }, { lo: 2, hi: 4 })).toEqual({ entering: [], leaving: [] });
  });

  it('重ならない範囲（{1,2} → {5,6}）でも entering=[5,6]・leaving=[1,2]', () => {
    expect(rangeDiff({ lo: 1, hi: 2 }, { lo: 5, hi: 6 })).toEqual({
      entering: [5, 6],
      leaving: [1, 2]
    });
  });
});
