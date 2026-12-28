// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { PeaksAccumulator } from './peaksAccumulator';

/** s16le のバッファを作る */
function s16(values: number[]): Buffer {
  const b = Buffer.alloc(values.length * 2);
  values.forEach((v, i) => b.writeInt16LE(v, i * 2));
  return b;
}

describe('PeaksAccumulator（固定サンプル数）', () => {
  it('区間ごとに min/max を s16>>8 の Int8 で出す', () => {
    const acc = PeaksAccumulator.fixed(2);
    acc.push(s16([256, -512, 32767, -32768]));
    expect(Array.from(acc.finish())).toEqual([-2, 1, -128, 127]);
    expect(acc.totalSamples).toBe(4);
  });

  it('チャンク境界・奇数バイトの持ち越しでも一括と同じ結果', () => {
    const buf = s16([100, 300, -700, 900, 50, -50, 4000]);
    const whole = PeaksAccumulator.fixed(3);
    whole.push(buf);
    const split = PeaksAccumulator.fixed(3);
    // 1 サンプルの途中（奇数バイト）で割る
    split.push(buf.subarray(0, 3));
    split.push(buf.subarray(3, 4));
    split.push(buf.subarray(4));
    expect(Array.from(split.finish())).toEqual(Array.from(whole.finish()));
  });

  it('最後の端数区間も出す', () => {
    const acc = PeaksAccumulator.fixed(4);
    acc.push(s16([0, 0, 0, 0, 2560]));
    const out = acc.finish();
    expect(out.length).toBe(4);
    expect(Array.from(out.subarray(2))).toEqual([10, 10]);
  });

  it('入力なしは空', () => {
    expect(PeaksAccumulator.fixed(4).finish().length).toBe(0);
  });
});

describe('PeaksAccumulator（区間数指定）', () => {
  it('総サンプル数を n 区間へ均等に割り、必ず n 区間を返す', () => {
    const acc = PeaksAccumulator.forCount(8, 4);
    acc.push(s16([256, 512, -256, -512, 0, 0, 1024, 2048]));
    expect(Array.from(acc.finish())).toEqual([1, 2, -2, -1, 0, 0, 4, 8]);
  });

  it('入力が足りない末尾は 0 で埋める', () => {
    const acc = PeaksAccumulator.forCount(8, 4);
    acc.push(s16([256, 256]));
    const out = acc.finish();
    expect(out.length).toBe(8);
    expect(Array.from(out.subarray(2))).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('総サンプル数を超えた入力は無視する', () => {
    const acc = PeaksAccumulator.forCount(2, 2);
    acc.push(s16([256, 256, 9999, 9999]));
    expect(acc.finish().length).toBe(4);
  });
});
