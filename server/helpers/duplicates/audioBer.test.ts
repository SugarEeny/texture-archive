// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { bestBer, packFingerprint, unpackFingerprint } from './audioBer';

// 決定的な擬似乱数（テストを flaky にしないため）
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const randomWords = (n: number, seed: number): number[] => {
  const rnd = mulberry32(seed);
  return Array.from({ length: n }, () => (rnd() * 0x100000000) | 0);
};

describe('packFingerprint / unpackFingerprint', () => {
  it('Int32 LE で往復できる', () => {
    // fpcalc -raw の整数列を Bytes 列へ詰めて DB に入れ、読むときに戻す
    const words = [0, 1, -1, 2147483647, -2147483648, 627964279];
    expect(unpackFingerprint(packFingerprint(words))).toEqual(words);
  });

  it('空でも往復できる', () => {
    expect(unpackFingerprint(packFingerprint([]))).toEqual([]);
  });

  it('語数 × 4 バイトになる', () => {
    // 実測: fpcalc -length 120 は 948 語 → 3,792 バイト（1 トラック 3.8KB）
    expect(packFingerprint(new Array(948).fill(0)).length).toBe(948 * 4);
  });
});

describe('bestBer', () => {
  const OPTS = { maxOffsetFrames: 80 };

  it('同一の指紋 → BER 0 / オフセット 0', () => {
    const w = randomWords(500, 1);
    expect(bestBer(w, w, OPTS)).toMatchObject({ ber: 0, offset: 0 });
  });

  it('全ビット反転 → BER 1（オフセットを固定して数え方そのものを確かめる）', () => {
    // スライド探索を有効にすると、反転していても別のオフセットで偶然の一致
    // （≈0.5）が見つかってしまう。ビットの数え方を検証したいので幅 0 で測る
    const w = randomWords(500, 2);
    const flipped = w.map((x) => ~x);
    expect(bestBer(w, flipped, { maxOffsetFrames: 0 })?.ber).toBe(1);
  });

  it('反転した指紋でもスライドすれば偶然の一致が見つかる（最小を返す性質）', () => {
    const w = randomWords(500, 2);
    const flipped = w.map((x) => ~x);
    const r = bestBer(w, flipped, OPTS);
    // 同一音源のしきい値（5%）よりはるかに悪いので、同一とは判定されない
    expect(r!.ber).toBeGreaterThan(0.4);
  });

  it('無関係な指紋 → BER は 0.5 前後（実測の別の曲は 49.6%）', () => {
    const a = randomWords(500, 3);
    const b = randomWords(500, 4);
    const r = bestBer(a, b, OPTS);
    expect(r!.ber).toBeGreaterThan(0.4);
    expect(r!.ber).toBeLessThan(0.6);
  });

  it('時間がずれていてもスライド探索で見つける', () => {
    // 実測: 先頭 2 秒カットは offset 0 のままだと BER 42.84% だが、
    // 16 フレームずらすと 2.09% まで下がる（1 フレーム = 0.1245 秒）
    const full = randomWords(500, 5);
    const trimmed = full.slice(16); // 先頭 16 フレームを落とした版
    const r = bestBer(full, trimmed, OPTS);
    expect(r!.ber).toBe(0);
    expect(Math.abs(r!.offset)).toBe(16);
  });

  it('スライドの範囲を超えたずれは見つけられない', () => {
    const full = randomWords(500, 6);
    const trimmed = full.slice(100);
    const r = bestBer(full, trimmed, { maxOffsetFrames: 10 });
    expect(r!.ber).toBeGreaterThan(0.4); // 別物と区別がつかない
  });

  it('重なりが足りなければ null（判定を諦める）', () => {
    expect(bestBer(randomWords(5, 7), randomWords(5, 8), { maxOffsetFrames: 80 })).toBeNull();
  });

  it('どちらかが空なら null', () => {
    expect(bestBer([], randomWords(500, 9), OPTS)).toBeNull();
    expect(bestBer(randomWords(500, 10), [], OPTS)).toBeNull();
  });

  it('比較したフレーム数を返す（根拠として画面に出す）', () => {
    const w = randomWords(500, 11);
    expect(bestBer(w, w, OPTS)?.overlap).toBe(500);
  });
});
