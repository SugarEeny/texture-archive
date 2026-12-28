// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { selectAudioRepresentatives } from './audioRepresentatives';

describe('selectAudioRepresentatives', () => {
  it('値の昇順で上限まで選ぶ', () => {
    expect(selectAudioRepresentatives([5, 1, 4, 2, 3], 3)).toEqual([1, 2, 3]);
  });

  it('上限より少なければ全部返す（昇順）', () => {
    expect(selectAudioRepresentatives([3, 1, 2], 10)).toEqual([1, 2, 3]);
  });

  it('同じ語は 1 つに畳む', () => {
    expect(selectAudioRepresentatives([7, 7, 7, 1], 10)).toEqual([1, 7]);
  });

  it('符号付き 32bit をビット列の順で扱う（負値を先頭に寄せない）', () => {
    // 出力は符号なし 32bit を | 0 で畳んだもの。素朴に数値ソートすると
    // 上位ビットが立った語（負値）が常に先頭に来て、選択が偏る
    const picked = selectAudioRepresentatives([-1, 1, -2, 2], 2);
    expect(picked).toEqual([1, 2]);
  });

  it('空なら空', () => {
    expect(selectAudioRepresentatives([], 32)).toEqual([]);
  });

  it('上限が 0 以下なら空', () => {
    expect(selectAudioRepresentatives([1, 2, 3], 0)).toEqual([]);
  });

  it('同じ語の集合なら並び順が違っても同じ結果になる', () => {
    const words = [9, 3, 7, 1, 5];
    expect(selectAudioRepresentatives(words, 3)).toEqual(
      selectAudioRepresentatives([...words].reverse(), 3)
    );
  });
});
