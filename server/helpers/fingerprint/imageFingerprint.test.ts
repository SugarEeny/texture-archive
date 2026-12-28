// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { selectImageRepresentatives } from './imageFingerprint';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20260821);
const hash = (): string =>
  Array.from({ length: 16 }, () => Math.floor(rnd() * 16).toString(16)).join('');

/** ページ番号順に並んだ ImageMeta 相当の配列を作る */
const pages = (n: number, start = 0) =>
  Array.from({ length: n }, (_, i) => ({ fileIndex: 0, entryIndex: start + i, pHash64: hash() }));

describe('selectImageRepresentatives', () => {
  it('上限まで選ぶ', () => {
    expect(selectImageRepresentatives(pages(100), 16)).toHaveLength(16);
  });

  it('上限より少なければ全部返す', () => {
    expect(selectImageRepresentatives(pages(9), 16)).toHaveLength(9);
  });

  it('表紙（最初のページ）は必ず含める', () => {
    const p = pages(100);
    const picked = selectImageRepresentatives(p, 16);
    expect(picked.some((x) => x.pHash64 === p[0].pHash64)).toBe(true);
  });

  it('縮退したページは選ばない', () => {
    const p = pages(20);
    p[5].pHash64 = '0000000000000000'; // 真っ白
    p[6].pHash64 = 'ffffffffffffffff'; // 真っ黒
    const picked = selectImageRepresentatives(p, 16);
    expect(picked.some((x) => x.pHash64 === '0000000000000000')).toBe(false);
    expect(picked.some((x) => x.pHash64 === 'ffffffffffffffff')).toBe(false);
  });

  it('表紙が縮退していれば表紙は諦める', () => {
    const p = pages(20);
    p[0].pHash64 = '0000000000000000';
    const picked = selectImageRepresentatives(p, 16);
    expect(picked.some((x) => x.pHash64 === '0000000000000000')).toBe(false);
    expect(picked).toHaveLength(16);
  });

  it('同じハッシュのページは 1 点に畳む', () => {
    const p = pages(20);
    const dup = p[3].pHash64;
    p[7].pHash64 = dup;
    p[11].pHash64 = dup;
    const picked = selectImageRepresentatives(p, 16);
    expect(picked.filter((x) => x.pHash64 === dup)).toHaveLength(1);
  });

  it('何度呼んでも同じ結果になる（並び順に依存しない）', () => {
    const p = pages(50);
    const shuffled = [...p].reverse();
    expect(
      selectImageRepresentatives(p, 16)
        .map((x) => x.pHash64)
        .sort()
    ).toEqual(
      selectImageRepresentatives(shuffled, 16)
        .map((x) => x.pHash64)
        .sort()
    );
  });

  it('先頭にページが 1 枚増えても選択がほぼ変わらない（位置ではなく値で選ぶ）', () => {
    // ここが位置ベースのサンプリングとの決定的な違い。
    // 「尺の 5%,11%,…」のような位置で選ぶと、1 ページずれただけで全点が別ページになり、
    // dHash は別ページ = 完全に別のハッシュなので集合一致でも救えない
    const base = pages(100);
    const withExtra = [{ fileIndex: 0, entryIndex: -1, pHash64: hash() }, ...base];

    const a = new Set(selectImageRepresentatives(base, 16).map((x) => x.pHash64));
    const b = new Set(selectImageRepresentatives(withExtra, 16).map((x) => x.pHash64));
    const overlap = [...a].filter((h) => b.has(h)).length;
    expect(overlap).toBeGreaterThanOrEqual(14); // 16 点中 14 点以上は共通
  });

  it('空なら空を返す', () => {
    expect(selectImageRepresentatives([], 16)).toEqual([]);
  });
});
