// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  releaseDateOfInstant,
  toUtcIso,
  collectedReleaseDateTime,
  mergeReleaseDateTime,
  addsReleaseTime
} from './releaseDateTime';

describe('releaseDateOfInstant', () => {
  // 日付は値に書かれたオフセット（= サイトの地域）の暦で読む。プロセスの TZ は読まない
  it('値のオフセットでの日付を返す', () => {
    expect(releaseDateOfInstant('2023-10-17T23:52:41+09:00')).toBe('2023-10-17');
    expect(releaseDateOfInstant('2026-09-20T14:59:00+00:00')).toBe('2026-09-20');
    expect(releaseDateOfInstant('2026-09-20T22:00:00-05:00')).toBe('2026-09-20');
  });

  it('Z と +00:00 と、コロン無しのオフセットを受ける', () => {
    expect(releaseDateOfInstant('2026-09-20T23:59:59Z')).toBe('2026-09-20');
    expect(releaseDateOfInstant('2026-09-20T23:59:59z')).toBe('2026-09-20');
    expect(releaseDateOfInstant('2023-10-17T00:10:00+0900')).toBe('2023-10-17');
  });

  it('秒・小数秒を省いた形も読む', () => {
    expect(releaseDateOfInstant('2023-10-17T23:52+09:00')).toBe('2023-10-17');
    expect(releaseDateOfInstant('2023-10-17T23:52:41.123+09:00')).toBe('2023-10-17');
  });

  it('オフセットの無い値は投げる（推定で日付を作らない）', () => {
    expect(() => releaseDateOfInstant('2023-10-17T23:52:41')).toThrow();
  });
});

describe('toUtcIso', () => {
  it('同じ瞬間なら書き方が違っても同じ UTC の ISO になる', () => {
    const want = '2023-10-17T14:52:41.000Z';
    expect(toUtcIso('2023-10-17T23:52:41+09:00')).toBe(want);
    expect(toUtcIso('2023-10-17T14:52:41Z')).toBe(want);
    expect(toUtcIso('2023-10-17T14:52:41+00:00')).toBe(want);
  });
});

describe('collectedReleaseDateTime', () => {
  it('日付は releaseDate を正とし、日時は UTC へ直す', () => {
    // サイトの地域の日付と、UTC の日付が違っても releaseDate を採る
    expect(
      collectedReleaseDateTime({
        releaseDate: '2026-09-21',
        releasedAt: '2026-09-20T15:30:00+00:00'
      })
    ).toEqual({ date: '2026-09-21', at: '2026-09-20T15:30:00.000Z' });
  });

  it('releaseDate が無ければ日時のオフセットでの日付を使う', () => {
    expect(collectedReleaseDateTime({ releasedAt: '2023-10-17T23:52:41+09:00' })).toEqual({
      date: '2023-10-17',
      at: '2023-10-17T14:52:41.000Z'
    });
  });

  it('日付だけなら日時は無い（00:00 で埋めない）', () => {
    expect(collectedReleaseDateTime({ releaseDate: '2026-10-17' })).toEqual({
      date: '2026-10-17',
      at: undefined
    });
  });

  it('どちらも無ければ両方 undefined', () => {
    expect(collectedReleaseDateTime({})).toEqual({ date: undefined, at: undefined });
  });
});

describe('mergeReleaseDateTime', () => {
  const current = { date: '2023-10-17', at: '2023-10-17T14:52:41.000Z' };

  it('届いた側に日時があれば日付と日時を両方書く', () => {
    expect(
      mergeReleaseDateTime(current, { date: '2023-10-18', at: '2023-10-18T01:00:00.000Z' })
    ).toEqual({ date: '2023-10-18', at: '2023-10-18T01:00:00.000Z' });
  });

  it('日付だけ届いて日付が同じなら、作品の日時を残す', () => {
    expect(mergeReleaseDateTime(current, { date: '2023-10-17' })).toEqual(current);
    expect(mergeReleaseDateTime(current, { date: '2023-10-17', at: null })).toEqual(current);
  });

  it('日付だけ届いて日付が変わるなら、日時を外す（別の日の時刻を残さない）', () => {
    expect(mergeReleaseDateTime(current, { date: '2023-10-20' })).toEqual({
      date: '2023-10-20',
      at: null
    });
  });

  it('作品に日付が無ければ届いた日付だけ', () => {
    expect(mergeReleaseDateTime({ date: null, at: null }, { date: '2023-10-20' })).toEqual({
      date: '2023-10-20',
      at: null
    });
  });
});

describe('addsReleaseTime', () => {
  const incoming = { date: '2023-10-17', at: '2023-10-17T14:52:41.000Z' };

  // 上書きなしの取り込みでも、時刻を足すだけなら既定で選ぶ（送り直した時刻が作品へ入る道）
  it('日付が同じで、作品に日時が無く、届いた側にあるとき true', () => {
    expect(addsReleaseTime({ date: '2023-10-17', at: null }, incoming)).toBe(true);
  });

  it('作品に日時が既にあれば false（人が直した時刻を上書きしない）', () => {
    expect(addsReleaseTime({ date: '2023-10-17', at: '2023-10-17T00:00:00.000Z' }, incoming)).toBe(
      false
    );
  });

  it('日付が違えば false（日付の上書きになる）', () => {
    expect(addsReleaseTime({ date: '2023-10-16', at: null }, incoming)).toBe(false);
  });

  it('届いた側に日時が無ければ false', () => {
    expect(addsReleaseTime({ date: '2023-10-17', at: null }, { date: '2023-10-17' })).toBe(false);
  });

  it('作品に日付が無ければ false（空欄の補完は日付の規則で選ばれる）', () => {
    expect(addsReleaseTime({ date: null, at: null }, incoming)).toBe(false);
  });
});
