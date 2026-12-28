// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseWindowQuery } from './peaksWindow';
import { PEAKS_WINDOW_MAX_BUCKETS, PEAKS_WINDOW_MAX_SEC } from '../../../../src/types/waveform';

describe('parseWindowQuery', () => {
  it('正常値を返す', () => {
    expect(parseWindowQuery({ start: '1.5', end: '4', n: '300' })).toEqual({
      startSec: 1.5,
      durationSec: 2.5,
      n: 300
    });
  });

  it.each([
    [{ start: 'a', end: '4', n: '10' }],
    [{ start: '1', end: '4' }],
    [{ start: '-1', end: '4', n: '10' }],
    [{ start: '4', end: '4', n: '10' }],
    [{ start: '5', end: '4', n: '10' }],
    [{ start: '0', end: String(PEAKS_WINDOW_MAX_SEC + 1), n: '10' }],
    [{ start: '0', end: '1', n: String(PEAKS_WINDOW_MAX_BUCKETS + 1) }],
    [{ start: '0', end: '1', n: '0' }],
    [{ start: '0', end: '1', n: '1.5' }],
    [{ start: '0', end: 'Infinity', n: '10' }]
  ])('不正は null: %j', (q) => {
    expect(parseWindowQuery(q)).toBeNull();
  });

  it('上限ちょうどは許す', () => {
    expect(
      parseWindowQuery({
        start: '0',
        end: String(PEAKS_WINDOW_MAX_SEC),
        n: String(PEAKS_WINDOW_MAX_BUCKETS)
      })
    ).not.toBeNull();
  });
});
