// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { prepareQuery, similarityTo } from './titleSimilarity';

describe('similarityTo 完全一致', () => {
  it('同じ幹どうしは 1', () => {
    expect(similarityTo(prepareQuery('onepiece'), 'onepiece')).toBe(1);
  });
});

describe('similarityTo bigram Dice 係数', () => {
  it('bigram を1つ共有する3文字どうしは 0.5（2*1/(2+2)）', () => {
    expect(similarityTo(prepareQuery('あいう'), 'あいえ')).toBe(0.5);
  });

  it('共通 bigram が無ければ 0', () => {
    expect(similarityTo(prepareQuery('onepiece'), 'ばらーど')).toBe(0);
  });
});

describe('similarityTo bigram を作れない短い幹', () => {
  it('1文字どうしは同じなら 1 / 違えば 0（0除算を作らない）', () => {
    expect(similarityTo(prepareQuery('あ'), 'あ')).toBe(1);
    expect(similarityTo(prepareQuery('あ'), 'い')).toBe(0);
  });

  it('1文字と複数文字は 0', () => {
    expect(similarityTo(prepareQuery('あ'), 'あいう')).toBe(0);
    expect(similarityTo(prepareQuery('あいう'), 'あ')).toBe(0);
  });
});

describe('similarityTo 空の幹', () => {
  it('空文字はどちら側でも 0（空の幹を全件マッチさせない）', () => {
    expect(similarityTo(prepareQuery(''), 'onepiece')).toBe(0);
    expect(similarityTo(prepareQuery('onepiece'), '')).toBe(0);
    expect(similarityTo(prepareQuery(''), '')).toBe(0);
  });
});

describe('similarityTo 繰り返し bigram（多重集合）', () => {
  it('「ももももも」と「もももも」は 6/7（集合でなく多重集合で数える）', () => {
    // A = もも×4（|A| = 4） / B = もも×3（|B| = 3） → 2*3/(4+3)
    expect(similarityTo(prepareQuery('ももももも'), 'もももも')).toBeCloseTo(6 / 7, 10);
  });
});

describe('similarityTo 対称性', () => {
  it('どちらをクエリにしても同じ値になる', () => {
    const a = 'あいうえお';
    const b = 'あいうえ';
    expect(similarityTo(prepareQuery(a), b)).toBe(similarityTo(prepareQuery(b), a));
    expect(similarityTo(prepareQuery('onepiece'), 'onepiec')).toBe(
      similarityTo(prepareQuery('onepiec'), 'onepiece')
    );
  });
});

describe('similarityTo 長さ比の枝刈り', () => {
  it('長さ比 0.5 ちょうどは枝刈りせず Dice を返す（4文字 vs 8文字 = 2*3/(3+7)）', () => {
    expect(similarityTo(prepareQuery('もももも'), 'もももももももも')).toBeCloseTo(0.6, 10);
  });

  // 同じ文字の繰り返し = bigram の重なりが最大になる最良ケース。
  // そこですら閾値 0.6 に届かないので、長さ比 0.5 未満を 0 に落としても運用結果は変わらない。
  it.each([
    // [クエリ長, 候補長, 枝刈りしなかった場合の Dice（手計算）]
    [2, 5, 0.4],
    [4, 9, 6 / 11],
    [5, 11, 8 / 14]
  ])('長さ比 0.5 未満は 0（%i文字 vs %i文字）', (queryLen, targetLen, unpruned) => {
    expect(unpruned).toBeLessThan(0.6);
    expect(similarityTo(prepareQuery('も'.repeat(queryLen)), 'も'.repeat(targetLen))).toBe(0);
  });
});
