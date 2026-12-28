// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { collectPairs } from './collectPairs';

const bucketsOf = (entries: Record<string, number[]>): Map<string, number[]> =>
  new Map(Object.entries(entries));

describe('collectPairs', () => {
  it('バケット内の全組み合わせをペアにする', () => {
    const { pairs } = collectPairs(bucketsOf({ 'image:0:aaaa': [1, 2, 3] }), {
      maxCandidatePairs: 1000
    });
    expect(pairs.map((p) => [p.a, p.b])).toEqual([
      [1, 2],
      [1, 3],
      [2, 3]
    ]);
    expect(pairs.every((p) => p.hits === 1)).toBe(true);
  });

  it('ペアは a < b に正規化される', () => {
    const { pairs } = collectPairs(bucketsOf({ 'image:0:aaaa': [7, 3] }), {
      maxCandidatePairs: 1000
    });
    expect(pairs).toEqual([{ a: 3, b: 7, hits: 1 }]);
  });

  it('複数ブロックで当たったペアはヒット数が増える（＝根拠の強さ）', () => {
    const { pairs } = collectPairs(
      bucketsOf({
        'image:0:aaaa': [1, 2],
        'image:1:bbbb': [1, 2],
        'image:2:cccc': [1, 2]
      }),
      { maxCandidatePairs: 1000 }
    );
    expect(pairs).toEqual([{ a: 1, b: 2, hits: 3 }]);
  });

  it('1 件しか入っていないバケットはペアを作らない', () => {
    const { pairs } = collectPairs(bucketsOf({ 'image:0:aaaa': [1], 'image:1:bbbb': [2] }), {
      maxCandidatePairs: 1000
    });
    expect(pairs).toEqual([]);
  });

  it('ヒット数の多い順に並ぶ', () => {
    const { pairs } = collectPairs(
      bucketsOf({
        'image:0:aaaa': [1, 2, 3],
        'image:1:bbbb': [2, 3],
        'image:2:cccc': [2, 3]
      }),
      { maxCandidatePairs: 1000 }
    );
    expect(pairs[0]).toEqual({ a: 2, b: 3, hits: 3 });
  });

  it('上限を超えたら打ち切り、打ち切ったことを報告する', () => {
    // 20 件のバケットは C(20,2) = 190 ペアを生む
    const many = Array.from({ length: 20 }, (_, i) => i + 1);
    const { pairs, truncated } = collectPairs(bucketsOf({ 'image:0:aaaa': many }), {
      maxCandidatePairs: 50
    });
    expect(truncated).toBe(true);
    expect(pairs.length).toBeLessThanOrEqual(50);
  });

  it('打ち切らなければ truncated は false', () => {
    const { truncated } = collectPairs(bucketsOf({ 'image:0:aaaa': [1, 2] }), {
      maxCandidatePairs: 50
    });
    expect(truncated).toBe(false);
  });

  it('小さいバケットを先に展開する（一致が具体的なほど候補として強い）', () => {
    // 大きいバケット（曖昧な一致）に上限を食われて、小さいバケット（強い一致）を
    // 取りこぼすことがないようにする
    const big = Array.from({ length: 30 }, (_, i) => i + 100);
    const { pairs } = collectPairs(bucketsOf({ 'image:0:big': big, 'image:1:small': [1, 2] }), {
      maxCandidatePairs: 10
    });
    expect(pairs.some((p) => p.a === 1 && p.b === 2)).toBe(true);
  });
});

describe('collectPairs — hits によるフィルタ', () => {
  it('minHits を満たさないペアは返さない', () => {
    // 16bit ブロックの偶然一致は 1 ブロックだけ当たることがほとんど。
    // 実測では無関係ペアの hits≥2 は 0.3% しかない一方、本物の重複は
    // 作品あたり 16 点の合計で hits 19〜34 に達する
    const { pairs } = collectPairs(
      bucketsOf({
        'image:0:aaaa': [1, 2], // このペアは 1 ブロックだけ
        'image:1:bbbb': [3, 4],
        'image:2:cccc': [3, 4] // このペアは 2 ブロック
      }),
      { maxCandidatePairs: 1000, minHits: 2 }
    );
    expect(pairs).toEqual([{ a: 3, b: 4, hits: 2 }]);
  });

  it('minHits を省略すると 1 件ヒットでも返す（既定は絞らない）', () => {
    const { pairs } = collectPairs(bucketsOf({ 'image:0:aaaa': [1, 2] }), {
      maxCandidatePairs: 1000
    });
    expect(pairs).toEqual([{ a: 1, b: 2, hits: 1 }]);
  });

  it('上限に達した後も、既に見つけたペアのヒット数は数え続ける', () => {
    // 打ち切りで hits の計上まで止めると、上限付近で見つかったペアの hits が
    // 過小評価され、minHits で本物が落ちる
    const { pairs, truncated } = collectPairs(
      bucketsOf({
        'image:0:small': [1, 2], // 先に展開される（小さいバケット優先）
        'image:1:same': [1, 2], // 上限到達後でもここで hits が 2 になるべき
        'image:2:big': [10, 11, 12, 13, 14]
      }),
      { maxCandidatePairs: 1, minHits: 1 }
    );
    expect(truncated).toBe(true);
    expect(pairs).toEqual([{ a: 1, b: 2, hits: 2 }]);
  });

  it('フィルタで 0 件になっても truncated は保たれる', () => {
    const { pairs, truncated } = collectPairs(
      bucketsOf({ 'image:0:a': [1, 2], 'image:1:b': [3, 4, 5] }),
      { maxCandidatePairs: 1, minHits: 4 }
    );
    expect(pairs).toEqual([]);
    expect(truncated).toBe(true);
  });
});
