// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { hammingDistanceHex } from '../perceptualHash';
import { blockKeysFor, buildBlockIndex } from './blockIndex';

// 決定的な擬似乱数（テストを flaky にしないため Math.random は使わない）
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randomHash64 = (rnd: () => number): string =>
  Array.from({ length: 16 }, () => Math.floor(rnd() * 16).toString(16)).join('');

/** hash の bitIndex 番目（MSB ファースト）を反転する */
function flipBit(hash: string, bitIndex: number): string {
  const nibbleIdx = Math.floor(bitIndex / 4);
  const bitInNibble = 3 - (bitIndex % 4);
  const nibble = parseInt(hash[nibbleIdx], 16) ^ (1 << bitInNibble);
  return hash.slice(0, nibbleIdx) + nibble.toString(16) + hash.slice(nibbleIdx + 1);
}

describe('blockKeysFor', () => {
  it('画像・動画は 64bit を 4×16bit に割る', () => {
    expect(blockKeysFor('image', '0123456789abcdef')).toEqual(['0123', '4567', '89ab', 'cdef']);
    expect(blockKeysFor('video', '0123456789abcdef')).toEqual(['0123', '4567', '89ab', 'cdef']);
  });

  it('音声は分割せず 32bit の完全一致で引く', () => {
    // Chromaprint のサブ指紋は、同一音源なら 78.5% が距離 0 で一致する（実測）。
    // 近傍探索が要らないので分割しない
    expect(blockKeysFor('audio', '89abcdef')).toEqual(['89abcdef']);
  });

  it('距離 3 までは必ずどれか 1 ブロックが完全一致する（鳩の巣原理）', () => {
    const rnd = mulberry32(20260821);
    for (let trial = 0; trial < 300; trial++) {
      const base = randomHash64(rnd);
      // 相異なる 3 ビットを反転する
      const bits = new Set<number>();
      while (bits.size < 3) bits.add(Math.floor(rnd() * 64));
      let mutated = base;
      for (const b of bits) mutated = flipBit(mutated, b);

      expect(hammingDistanceHex(base, mutated)).toBe(3);
      const a = blockKeysFor('image', base);
      const m = blockKeysFor('image', mutated);
      expect(a.some((k, i) => k === m[i])).toBe(true);
    }
  });

  it('距離 4 では保証されない（各ブロックに 1 ビットずつ散らばる場合）', () => {
    // 保証範囲の外側を明示しておく。だから精査側で距離 ≤5 まで許容する
    const base = '0000000000000000';
    const spread = '1000100010001000'; // 16bit ブロックごとに 1 ビット
    expect(hammingDistanceHex(base, spread)).toBe(4);
    const a = blockKeysFor('image', base);
    const b = blockKeysFor('image', spread);
    expect(a.some((k, i) => k === b[i])).toBe(false);
  });
});

describe('buildBlockIndex', () => {
  const row = (
    contentId: number,
    hash: string,
    ordinal = 0,
    kind: 'image' | 'video' | 'audio' = 'image'
  ) => ({
    contentId,
    kind,
    ordinal,
    hash
  });
  // popcount が 4〜60 に収まる（＝縮退しない）ハッシュ
  const NORMAL_A = '4f4f4e4d4decbcb4';
  const NORMAL_B = '1234567890abcdef';

  it('同じハッシュを持つ作品は同じバケットに入る', () => {
    const { buckets } = buildBlockIndex([row(1, NORMAL_A), row(2, NORMAL_A)], { bucketLimit: 64 });
    const nonEmpty = [...buckets.values()].filter((ids) => ids.length >= 2);
    expect(nonEmpty.length).toBe(4); // 4 ブロックすべてで一致する
    expect(nonEmpty[0]).toEqual([1, 2]);
  });

  it('無関係なハッシュは同じバケットに入らない', () => {
    const { buckets } = buildBlockIndex([row(1, NORMAL_A), row(2, NORMAL_B)], { bucketLimit: 64 });
    expect([...buckets.values()].every((ids) => ids.length === 1)).toBe(true);
  });

  it('縮退したハッシュは索引に載せない', () => {
    const { buckets, stats } = buildBlockIndex(
      [row(1, '0000000000000000'), row(2, 'ffffffffffffffff'), row(3, NORMAL_A)],
      { bucketLimit: 64 }
    );
    expect(stats.degenerateSkipped).toBe(2);
    expect([...buckets.values()].flat()).toEqual([3, 3, 3, 3]);
  });

  it('同じ作品が同じバケットに二重に入らない（静止画的な動画で同一ハッシュが並ぶ）', () => {
    const { buckets } = buildBlockIndex([row(1, NORMAL_A, 0), row(1, NORMAL_A, 1)], {
      bucketLimit: 64
    });
    expect([...buckets.values()].every((ids) => ids.length === 1)).toBe(true);
  });

  it('種別が違うものは突き合わせない', () => {
    const { buckets } = buildBlockIndex(
      [row(1, NORMAL_A, 0, 'image'), row(2, NORMAL_A, 0, 'video')],
      {
        bucketLimit: 64
      }
    );
    expect([...buckets.values()].every((ids) => ids.length === 1)).toBe(true);
  });

  it('上限を超えたバケットは丸ごと捨て、捨てた数を報告する', () => {
    // 同じハッシュを持つ作品を上限より多く作る（実データの真っ白ページ相当の状況）
    const rows = Array.from({ length: 10 }, (_, i) => row(i + 1, NORMAL_A));
    const { buckets, stats } = buildBlockIndex(rows, { bucketLimit: 5 });
    expect(buckets.size).toBe(0);
    expect(stats.droppedBuckets).toBe(4); // 4 ブロックすべてが超過
    expect(stats.droppedRows).toBe(40); // 10 作品 × 4 ブロック
  });

  it('ブロックごとの統計を返す（偏りを可視化して silent cap を作らない）', () => {
    const { stats } = buildBlockIndex([row(1, NORMAL_A), row(2, NORMAL_B)], { bucketLimit: 64 });
    expect(stats.perBlock).toHaveLength(4);
    expect(stats.perBlock[0]).toMatchObject({ blockNo: 0, distinctKeys: 2, maxBucket: 1 });
    expect(stats.rows).toBe(2);
  });

  it('音声は分割しないので 1 作品 1 キーだけ載る', () => {
    const { buckets, stats } = buildBlockIndex(
      [row(1, '89abcdef', 0, 'audio'), row(2, '89abcdef', 0, 'audio')],
      { bucketLimit: 64 }
    );
    expect(buckets.size).toBe(1);
    expect([...buckets.values()][0]).toEqual([1, 2]);
    expect(stats.perBlock).toHaveLength(1);
  });
});
