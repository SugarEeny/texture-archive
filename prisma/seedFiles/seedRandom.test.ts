// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRandom, hashString, randomInt } from './seedRandom';

// seed の生成物はキャッシュのキーと中身が一致している前提なので、同じ文字列からは
// 実行のたびに同じ列が出ないといけない（Math.random は使えない）
describe('seedRandom', () => {
  it('同じ文字列からは同じ列が出る', () => {
    const a = createRandom('放課後の秘密/p1');
    const b = createRandom('放課後の秘密/p1');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('文字列が違えば列も違う', () => {
    const a = createRandom('放課後の秘密/p1');
    const b = createRandom('放課後の秘密/p2');
    expect(a()).not.toBe(b());
  });

  it('値は 0 以上 1 未満', () => {
    const r = createRandom('range');
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('randomInt は両端を含む範囲に収まり、両端も出る', () => {
    const r = createRandom('int');
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const v = randomInt(r, 3, 6);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });

  it('hashString は 32 bit の符号なし整数で、日本語でも決定的', () => {
    const h = hashString('癒しの ASMR 音声パック');
    expect(h).toBe(hashString('癒しの ASMR 音声パック'));
    expect(Number.isInteger(h)).toBe(true);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThan(2 ** 32);
    expect(h).not.toBe(hashString('癒しの ASMR 音声パック2'));
  });
});
