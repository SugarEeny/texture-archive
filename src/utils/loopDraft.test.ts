import { describe, expect, it } from 'vitest';
import { MIN_LOOP_SEC } from './loopRange';
import { formatPreciseTime, frameAt, frameBefore, setDraftEdge, snapToFrame } from './loopDraft';

describe('formatPreciseTime', () => {
  it('1 時間未満も時を付けてミリ秒まで出す', () => {
    expect(formatPreciseTime(83.456)).toBe('00:01:23.456');
  });
  it('1 時間以上と 0 / 負値', () => {
    expect(formatPreciseTime(3723.5)).toBe('01:02:03.500');
    expect(formatPreciseTime(0)).toBe('00:00:00.000');
    expect(formatPreciseTime(-1)).toBe('00:00:00.000');
  });
});

describe('setDraftEdge', () => {
  it('A は B の手前 MIN_LOOP_SEC で止まり、入れ替わらない', () => {
    expect(setDraftEdge({ a: 1, b: 5 }, 'a', 9, 100)).toEqual({ a: 5 - MIN_LOOP_SEC, b: 5 });
  });
  it('B は A の先 MIN_LOOP_SEC で止まる', () => {
    expect(setDraftEdge({ a: 1, b: 5 }, 'b', 0, 100)).toEqual({ a: 1, b: 1 + MIN_LOOP_SEC });
  });
  it('0〜duration に収める', () => {
    expect(setDraftEdge({ a: 1, b: 5 }, 'a', -3, 100).a).toBe(0);
    expect(setDraftEdge({ a: 1, b: 5 }, 'b', 500, 100).b).toBe(100);
  });
  it('通常は t にそのまま動かす（ms 丸め）', () => {
    expect(setDraftEdge({ a: 1, b: 5 }, 'b', 7.12345, 100).b).toBe(7.123);
  });
});

describe('コマ換算', () => {
  it('frameAt はコマ境界の誤差を許容して切り捨てる', () => {
    expect(frameAt(1, 30)).toBe(30);
    expect(frameAt(0.99999, 30)).toBe(30);
    expect(frameAt(1.02, 30)).toBe(30);
  });
  it('snapToFrame は含むコマの先頭へ吸着する', () => {
    expect(snapToFrame(1.02, 30)).toBe(1);
    expect(snapToFrame(1.04, 30)).toBe(1.033);
  });
  it('frameBefore は境界ちょうどなら 1 つ前、途中なら含むコマ', () => {
    expect(frameBefore(1, 30)).toBe(29);
    expect(frameBefore(1.02, 30)).toBe(30);
  });
});
