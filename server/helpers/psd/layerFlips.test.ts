// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { encodeLayerFlips, decodeLayerFlips } from './layerFlips';

describe('encodeLayerFlips / decodeLayerFlips', () => {
  it('往復で一致する（複数 id、バイト境界をまたぐ）', () => {
    const ids = new Set([0, 5, 9, 16, 17, 63]);
    const encoded = encodeLayerFlips(ids);
    expect(decodeLayerFlips(encoded)).toEqual(ids);
  });

  it('往復で一致する（単一 id）', () => {
    const ids = new Set([3]);
    expect(decodeLayerFlips(encodeLayerFlips(ids))).toEqual(ids);
  });

  it(
    'encodeLayerFlips は正規形（最小バイト列）を返す — 末尾に冗長な 0 バイトを含む符号化を' +
      ' decode してから再 encode すると短くなる',
    () => {
      const ids = new Set([0, 5, 9]);
      const canonical = encodeLayerFlips(ids);
      expect(canonical).toBe('IQI');

      // canonical のバイト列は [0x21, 0x02]（id0/5 → byte0、id9 → byte1）。
      // 末尾に 0x00 を1バイト足した [0x21, 0x02, 0x00] を base64url にすると 'IQIA'
      // になる（24bit はちょうど 4 文字に割れ、末尾のパディングビットが不要なため
      // 手計算がそのまま文字列になる）。decodeLayerFlips はこの非正規形も許容し
      // 同じ ids を返すが、encodeLayerFlips は常に最小バイト列（canonical）へ戻す
      const nonCanonical = 'IQIA';
      expect(decodeLayerFlips(nonCanonical)).toEqual(ids);
      expect(nonCanonical).not.toBe(canonical);
      expect(encodeLayerFlips(decodeLayerFlips(nonCanonical))).toBe(canonical);
    }
  );

  it('base64url 以外の文字（+ / = 半角スペース）を含む文字列は decode で throw する', () => {
    expect(() => decodeLayerFlips('AA+A')).toThrow();
    expect(() => decodeLayerFlips('AA/A')).toThrow();
    expect(() => decodeLayerFlips('AA=A')).toThrow();
    expect(() => decodeLayerFlips('AA A')).toThrow();
  });

  it('ビット数が上限を超える文字列は decode で throw する', () => {
    // 4096 ビット（512 バイト）超になるよう十分長い文字列を組み立てる
    const huge = 'A'.repeat(1000);
    expect(() => decodeLayerFlips(huge)).toThrow();
  });

  it('id が上限（4096 ビット）以上、または負・非整数だと encode で throw する', () => {
    expect(() => encodeLayerFlips(new Set([4096]))).toThrow();
    expect(() => encodeLayerFlips(new Set([-1]))).toThrow();
    expect(() => encodeLayerFlips(new Set([1.5]))).toThrow();
  });

  it('空集合は encode で throw する', () => {
    expect(() => encodeLayerFlips(new Set())).toThrow();
  });

  it('空文字列は decode で throw する', () => {
    expect(() => decodeLayerFlips('')).toThrow();
  });
});
