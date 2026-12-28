// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  dwellBucketIndex,
  splitByThreshold,
  addDwellBuckets,
  readThresholdIndexFor,
  emptyDwellBuckets,
  DWELL_BUCKET_COUNT,
  type DwellBuckets
} from './dwellBuckets';

describe('dwellBucketIndex', () => {
  it('境界値は上のバケットに入れる', () => {
    expect(dwellBucketIndex(999)).toBe(0);
    expect(dwellBucketIndex(1_000)).toBe(1);
    expect(dwellBucketIndex(2_999)).toBe(1);
    expect(dwellBucketIndex(3_000)).toBe(2);
    expect(dwellBucketIndex(9_999)).toBe(2);
    expect(dwellBucketIndex(10_000)).toBe(3);
    expect(dwellBucketIndex(29_999)).toBe(3);
    expect(dwellBucketIndex(30_000)).toBe(4);
  });

  it('どれだけ長くても最上位バケットで頭打ちになる', () => {
    // 寝落ちセッションが上限を突き抜けて配列外を指さないこと
    expect(dwellBucketIndex(8 * 60 * 60 * 1000)).toBe(DWELL_BUCKET_COUNT - 1);
  });

  it('0・負値・NaN は最下位バケットに倒す', () => {
    expect(dwellBucketIndex(0)).toBe(0);
    expect(dwellBucketIndex(-1)).toBe(0);
    expect(dwellBucketIndex(NaN)).toBe(0);
  });
});

describe('splitByThreshold', () => {
  const buckets: DwellBuckets = [50, 20, 10, 5, 2];

  it('閾値以上を read、未満を skimmed に振り分ける', () => {
    expect(splitByThreshold(buckets, 1)).toEqual({ read: 37, skimmed: 50 });
    expect(splitByThreshold(buckets, 2)).toEqual({ read: 17, skimmed: 70 });
  });

  it('閾値を変えても総量は保存される', () => {
    // 「流し見を除外する」が「読んだ量を取りこぼす」に化けていないことの担保
    const total = buckets.reduce((a, b) => a + b, 0);
    for (let t = 0; t < DWELL_BUCKET_COUNT; t++) {
      const s = splitByThreshold(buckets, t);
      expect(s.read + s.skimmed).toBe(total);
    }
  });

  it('閾値 0 なら全部 read', () => {
    expect(splitByThreshold(buckets, 0)).toEqual({ read: 87, skimmed: 0 });
  });
});

describe('readThresholdIndexFor', () => {
  it('種別ごとの既定値を返す（novel は漫画より高い）', () => {
    expect(readThresholdIndexFor('manga')).toBe(1);
    expect(readThresholdIndexFor('novel')).toBe(2);
  });

  it('未知の種別は既定へ倒す', () => {
    expect(readThresholdIndexFor('unknown-type')).toBe(1);
  });

  it('設定で上書きできる', () => {
    expect(readThresholdIndexFor('manga', { manga: 3 })).toBe(3);
  });

  it('壊れた設定値は既定へ倒す（集計を止めない）', () => {
    expect(readThresholdIndexFor('manga', { manga: -1 })).toBe(1);
    expect(readThresholdIndexFor('manga', { manga: 99 })).toBe(1);
    expect(readThresholdIndexFor('manga', { manga: 1.5 })).toBe(1);
  });
});

describe('addDwellBuckets', () => {
  it('要素ごとに足す', () => {
    expect(addDwellBuckets([1, 2, 3, 4, 5], [10, 20, 30, 40, 50])).toEqual([11, 22, 33, 44, 55]);
  });

  it('空を足しても変わらない', () => {
    const a: DwellBuckets = [1, 2, 3, 4, 5];
    expect(addDwellBuckets(a, emptyDwellBuckets())).toEqual(a);
  });
});
