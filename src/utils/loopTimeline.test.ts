import { describe, expect, it } from 'vitest';
import { iterationAt, mediaToSource, sourceToMedia, type LoopSegment } from './loopTimeline';

const seg: LoopSegment = { startSec: 10, endSec: 14, periodSec: 4 };

describe('iterationAt', () => {
  it('周回の中は 0 始まりで数える', () => {
    expect(iterationAt(0, seg)).toBe(0);
    expect(iterationAt(3.9, seg)).toBe(0);
    expect(iterationAt(5, seg)).toBe(1);
  });

  it('ちょうど k*period は k 周目に入る（直前でない）', () => {
    expect(iterationAt(4, seg)).toBe(1);
    expect(iterationAt(8, seg)).toBe(2);
  });

  it('割り切れない周期でも k*period の境目は k 周目', () => {
    const s: LoopSegment = { startSec: 0, endSec: 3.3, periodSec: 3.3 };
    for (const k of [1, 3, 7, 10, 33, 999, 1000]) {
      expect(iterationAt(k * s.periodSec, s)).toBe(k);
    }
  });

  it('負・不正な周期は 0 周目', () => {
    expect(iterationAt(-1, seg)).toBe(0);
    expect(iterationAt(5, { ...seg, periodSec: 0 })).toBe(0);
  });
});

describe('mediaToSource', () => {
  it('周期内の余りを A に足す', () => {
    expect(mediaToSource(0, seg)).toBe(10);
    expect(mediaToSource(1.5, seg)).toBe(11.5);
    expect(mediaToSource(5.5, seg)).toBe(11.5);
  });

  it('周回の境目では A に戻る', () => {
    expect(mediaToSource(4, seg)).toBe(10);
  });

  it('周期が区間長より長くはみ出す分は B 未満に収める', () => {
    const s: LoopSegment = { startSec: 10, endSec: 14, periodSec: 4.02 };
    const r = mediaToSource(4.01, s);
    expect(r).toBeLessThan(14);
    expect(r).toBeGreaterThan(13.99);
  });

  it('1000 周回してもずれない', () => {
    const s: LoopSegment = { startSec: 10, endSec: 13.3, periodSec: 3.3 };
    const t = 1000 * s.periodSec + 1.1;
    expect(mediaToSource(t, s)).toBeCloseTo(11.1, 9);
  });
});

describe('sourceToMedia', () => {
  it('mediaNow が属する周回の中の時刻を返す', () => {
    expect(sourceToMedia(11.5, 0.2, seg)).toBe(1.5);
    expect(sourceToMedia(11.5, 9, seg)).toBe(9.5);
  });

  it('A ちょうどは含み、B ちょうどと窓の外は null', () => {
    expect(sourceToMedia(10, 5, seg)).toBe(4);
    expect(sourceToMedia(14, 5, seg)).toBeNull();
    expect(sourceToMedia(9.99, 5, seg)).toBeNull();
    expect(sourceToMedia(20, 5, seg)).toBeNull();
  });

  it('1000 周回しても往復で戻る', () => {
    const s: LoopSegment = { startSec: 10, endSec: 13.3, periodSec: 3.3 };
    const now = 1000 * s.periodSec + 0.5;
    const m = sourceToMedia(11.1, now, s);
    expect(m).not.toBeNull();
    expect(iterationAt(m as number, s)).toBe(1000);
    expect(m as number).toBeCloseTo(1000 * s.periodSec + 1.1, 9);
    expect(mediaToSource(m as number, s)).toBeCloseTo(11.1, 9);
  });
});
