import { describe, expect, it } from 'vitest';
import { judgeVideoMatch, scaledPosition, type VideoPoint } from './videoHashMatch';

const H = '5a5a5a5a5a5a5a5a';
const FAR = 'a5a5a5a5a5a5a5a5';
/** 下位 n ビットを反転させる */
const far = (n: number) =>
  (parseInt(H.slice(-2), 16) ^ ((1 << n) - 1)).toString(16).padStart(2, '0');
const hashAt = (d: number) => H.slice(0, -2) + far(d);
const pts = (n: number): VideoPoint[] =>
  Array.from({ length: n }, (_, i) => ({ posMs: (i + 1) * 1000, hash: H }));

describe('judgeVideoMatch', () => {
  it.each([
    ['全点一致', 10, 10, 10000, 10000, true],
    ['半数一致（比率 0.5）', 10, 5, 10000, 10000, true],
    ['半数未満', 10, 4, 10000, 10000, false],
    ['尺の差 10% 以内', 10, 10, 10000, 9000, true],
    ['尺の差 10% 超', 10, 10, 10000, 8900, false],
    ['3 点中 2 点（最小点数 3 未満）', 3, 2, 10000, 10000, false],
    ['3 点中 3 点', 3, 3, 10000, 10000, true],
    ['点数 2 の作品は 2 点そろえば成立', 2, 2, 10000, 10000, true],
    ['点数 2 の作品で 1 点だけは不成立', 2, 1, 10000, 10000, false],
    ['点が無い', 0, 0, 10000, 10000, false]
  ])('%s', (_name, total, matched, oldLen, newLen, expected) => {
    const hashes = Array.from({ length: total }, (_, i) => (i < matched ? H : FAR));
    expect(judgeVideoMatch(pts(total), hashes, oldLen, newLen)).toBe(expected);
  });

  it('距離 5 は一致・6 は不一致、抜けなかった点（null）は不一致', () => {
    const p = pts(3);
    expect(judgeVideoMatch(p, [hashAt(5), hashAt(5), hashAt(5)], 1000, 1000)).toBe(true);
    expect(judgeVideoMatch(p, [hashAt(6), hashAt(6), hashAt(6)], 1000, 1000)).toBe(false);
    expect(judgeVideoMatch(p, [H, H, null], 1000, 1000)).toBe(false);
  });
});

describe('scaledPosition', () => {
  it('尺に比例させ、尺の内側に収める', () => {
    expect(scaledPosition(5000, 10000, 20000)).toBe(10000);
    expect(scaledPosition(9999, 10000, 10000)).toBe(9999);
    expect(scaledPosition(10000, 10000, 10000)).toBe(9999);
  });
});
