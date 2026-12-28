import { describe, expect, it } from 'vitest';
import { buildPeakLevels, columnsFor, decodePeaks, pickLevel } from './waveformPeaks';
import type { WaveformPeaks } from '../types/waveform';

function encode(pairs: number[], bucketMicros = 10_000): ArrayBuffer {
  const buf = new ArrayBuffer(24 + pairs.length);
  const dv = new DataView(buf);
  'TAPK'.split('').forEach((ch, i) => dv.setUint8(i, ch.charCodeAt(0)));
  dv.setUint16(4, 1, true);
  dv.setUint32(8, bucketMicros, true);
  dv.setUint32(12, pairs.length / 2, true);
  dv.setUint32(16, (pairs.length / 2) * (bucketMicros / 1000), true);
  new Int8Array(buf, 24).set(pairs);
  return buf;
}

function peaks(n: number, bucketSec = 0.01, startSec = 0): WaveformPeaks {
  const data = new Int8Array(n * 2);
  for (let i = 0; i < n; i++) {
    data[i * 2] = -(i % 100);
    data[i * 2 + 1] = i % 100;
  }
  return { startSec, bucketSec, data };
}

describe('decodePeaks', () => {
  it('ヘッダと本体を復号する', () => {
    const p = decodePeaks(encode([-10, 20, -30, 40]));
    expect(p.bucketSec).toBeCloseTo(0.01);
    expect(p.startSec).toBe(0);
    expect(Array.from(p.data)).toEqual([-10, 20, -30, 40]);
  });
  it('不正は例外', () => {
    expect(() => decodePeaks(new ArrayBuffer(4))).toThrow();
    const bad = encode([1, 2]);
    new DataView(bad).setUint8(0, 0x58);
    expect(() => decodePeaks(bad)).toThrow();
    const ver = encode([1, 2]);
    new DataView(ver).setUint16(4, 9, true);
    expect(() => decodePeaks(ver)).toThrow();
    const trunc = encode([1, 2, 3, 4]).slice(0, 26);
    expect(() => decodePeaks(trunc)).toThrow();
  });
  it('count 0 でも復号できる', () => {
    expect(decodePeaks(encode([])).data.length).toBe(0);
  });
});

describe('buildPeakLevels', () => {
  it('×4 ずつ粗くし min の min / max の max を取る', () => {
    const base = peaks(1000);
    const levels = buildPeakLevels(base);
    expect(levels[0]).toBe(base);
    expect(levels[1].bucketSec).toBeCloseTo(0.04);
    expect(levels[1].data.length / 2).toBe(250);
    expect(levels[1].data[0]).toBe(-3);
    expect(levels[1].data[1]).toBe(3);
    expect(levels[levels.length - 1].data.length / 2).toBeLessThanOrEqual(400);
  });
  it('端数の区間も落とさない', () => {
    const levels = buildPeakLevels(peaks(1001));
    expect(levels[1].data.length / 2).toBe(251);
  });
  it('小さいデータは base のみ', () => {
    expect(buildPeakLevels(peaks(100))).toHaveLength(1);
  });
});

describe('pickLevel', () => {
  const levels = buildPeakLevels(peaks(10000));
  it('区間長 <= secPerPixel の最も粗い段', () => {
    const r = pickLevel(levels, 0.05);
    expect(r.peaks.bucketSec).toBeCloseTo(0.04);
    expect(r.needsWindow).toBe(false);
  });
  it('粗すぎれば base と needsWindow', () => {
    const r = pickLevel(levels, 0.005);
    expect(r.peaks).toBe(levels[0]);
    expect(r.needsWindow).toBe(true);
  });
  it('ちょうど等しい段を選ぶ', () => {
    expect(pickLevel(levels, 0.01).peaks).toBe(levels[0]);
  });
});

describe('columnsFor', () => {
  const p = peaks(100); // 0..1 秒
  it('列ごとの [min,max] を -1..1 で返す', () => {
    const out = columnsFor(p, { startSec: 0, spanSec: 1 }, 10);
    expect(out.length).toBe(20);
    expect(out[0]).toBeCloseTo(-9 / 128);
    expect(out[1]).toBeCloseTo(9 / 128);
    expect(out[18]).toBeCloseTo(-99 / 128);
  });
  it('範囲外は 0,0 で端の列は部分的に拾う', () => {
    const out = columnsFor(p, { startSec: 0.5, spanSec: 1 }, 10);
    expect(out[0]).not.toBe(0); // 0.5〜0.6
    expect(out[10]).toBe(0);
    expect(out[11]).toBe(0);
    const before = columnsFor(p, { startSec: -1, spanSec: 1.5 }, 15);
    expect(before[0]).toBe(0);
    expect(before[29]).not.toBe(0);
  });
  it('画素が区間より細かくても値を返す', () => {
    const out = columnsFor(p, { startSec: 0.5, spanSec: 0.02 }, 20);
    expect(out[1]).toBeGreaterThan(0);
  });
  it('窓の段（startSec あり）を扱える', () => {
    const w = peaks(10, 0.01, 5);
    const out = columnsFor(w, { startSec: 5, spanSec: 0.1 }, 10);
    expect(out[19]).toBeCloseTo(9 / 128);
  });
  it('空データ・幅 0 で落ちない', () => {
    const empty: WaveformPeaks = { startSec: 0, bucketSec: 0.01, data: new Int8Array(0) };
    expect(columnsFor(empty, { startSec: 0, spanSec: 1 }, 5)).toEqual(new Float32Array(10));
    expect(columnsFor(p, { startSec: 0, spanSec: 1 }, 0).length).toBe(0);
  });
});
