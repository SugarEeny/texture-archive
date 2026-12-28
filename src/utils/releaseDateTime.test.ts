import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  formValueOf,
  splitReleaseFormValue,
  formatReleaseDateTime,
  timePrecisionOf,
  truncateTime,
  toAcquiredAtInput,
  purchaseFormValueOf,
  formatPurchaseDay
} from './releaseDateTime';

// 端末の TZ で読み書きする関数なので、日本以外の端末も TZ を差し替えて確かめる
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('formValueOf', () => {
  it('日時があれば端末の TZ の「日付 時刻」にする', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(formValueOf('2023-10-17T00:00:00.000Z', '2023-10-17T14:52:00.000Z')).toBe(
      '2023-10-17 23:52'
    );
    vi.stubEnv('TZ', 'America/New_York');
    expect(formValueOf('2023-10-17T00:00:00.000Z', '2023-10-17T14:52:00.000Z')).toBe(
      '2023-10-17 10:52'
    );
  });

  it('秒があれば秒まで持つ（触らなければ保存で落ちない）', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(formValueOf(null, '2023-10-17T14:52:41.000Z')).toBe('2023-10-17 23:52:41');
  });

  // 日付は暦の日付（UTC 0 時に置いた値）。端末の TZ で読むと西の端末で前日になる
  // 取り込みダイアログも編集も、フォームの値を通る。ここで落とすと往復でミリ秒が消える
  it('ミリ秒があればミリ秒まで持つ（秒が 0 でも）', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(formValueOf(null, '2023-10-17T14:52:41.123Z')).toBe('2023-10-17 23:52:41.123');
    expect(formValueOf(null, '2023-10-17T14:52:00.050Z')).toBe('2023-10-17 23:52:00.050');
  });

  it('日時が無ければ日付だけ。端末の TZ に関係なく同じ日付', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(formValueOf('2024-12-01T00:00:00.000Z', null)).toBe('2024-12-01');
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(formValueOf('2024-12-01T00:00:00.000Z', null)).toBe('2024-12-01');
  });

  it('どちらも無ければ空', () => {
    expect(formValueOf(null, null)).toBe('');
  });
});

describe('splitReleaseFormValue', () => {
  it('時刻があれば端末の TZ の時刻として UTC の ISO にする', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(splitReleaseFormValue('2023-10-17 23:52')).toEqual({
      releaseDate: '2023-10-17',
      releasedAt: '2023-10-17T14:52:00.000Z'
    });
    vi.stubEnv('TZ', 'America/New_York');
    expect(splitReleaseFormValue('2023-10-17 23:52')).toEqual({
      releaseDate: '2023-10-17',
      releasedAt: '2023-10-18T03:52:00.000Z'
    });
  });

  it('秒も読む', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(splitReleaseFormValue('2023-10-17 23:52:41').releasedAt).toBe(
      '2023-10-17T14:52:41.000Z'
    );
  });

  it('ミリ秒も読む（桁が足りなければ右を 0 で埋める）', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(splitReleaseFormValue('2023-10-17 23:52:41.123').releasedAt).toBe(
      '2023-10-17T14:52:41.123Z'
    );
    expect(splitReleaseFormValue('2023-10-17 23:52:41.5').releasedAt).toBe(
      '2023-10-17T14:52:41.500Z'
    );
  });

  it('時刻が無ければ日時は null（00:00 で埋めない）', () => {
    expect(splitReleaseFormValue('2023-10-17')).toEqual({
      releaseDate: '2023-10-17',
      releasedAt: null
    });
    expect(splitReleaseFormValue('2023-10-17 ')).toEqual({
      releaseDate: '2023-10-17',
      releasedAt: null
    });
  });

  it('空なら両方 null', () => {
    expect(splitReleaseFormValue('')).toEqual({ releaseDate: null, releasedAt: null });
  });

  it('formValueOf と往復する', () => {
    for (const tz of ['Asia/Tokyo', 'America/New_York', 'Europe/London']) {
      vi.stubEnv('TZ', tz);
      for (const at of [
        '2023-10-17T14:52:00.000Z',
        '2023-10-17T14:52:41.000Z',
        '2023-10-17T14:52:41.123Z',
        '2023-10-17T14:52:00.007Z'
      ]) {
        expect(splitReleaseFormValue(formValueOf(null, at)).releasedAt).toBe(at);
      }
    }
  });
});

describe('formatReleaseDateTime', () => {
  it('日時があれば端末の TZ で、値が持つ桁まで出す（0 の秒・ミリ秒は出さない）', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    const day = '2023-10-17T00:00:00.000Z';
    expect(formatReleaseDateTime(day, '2023-10-17T14:52:00.000Z')).toBe('2023/10/17 23:52');
    expect(formatReleaseDateTime(day, '2023-10-17T14:52:41.000Z')).toBe('2023/10/17 23:52:41');
    expect(formatReleaseDateTime(day, '2023-10-17T14:52:41.123Z')).toBe('2023/10/17 23:52:41.123');
    expect(formatReleaseDateTime(day, '2023-10-17T14:52:00.050Z')).toBe('2023/10/17 23:52:00.050');
  });

  it('日時が無ければ暦の日付だけ（端末の TZ に関係なく同じ日付）', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(formatReleaseDateTime('2024-12-01T00:00:00.000Z', null)).toBe('2024/12/01');
  });

  it('どちらも無い・壊れた値なら null', () => {
    expect(formatReleaseDateTime(null, null)).toBeNull();
    expect(formatReleaseDateTime('not-a-date', undefined)).toBeNull();
  });
});

describe('timePrecisionOf', () => {
  it('時刻の文字列が持つ桁を返す（空は分）', () => {
    expect(timePrecisionOf('')).toBe('minute');
    expect(timePrecisionOf('23:52')).toBe('minute');
    expect(timePrecisionOf('23:52:41')).toBe('second');
    expect(timePrecisionOf('23:52:41.123')).toBe('millisecond');
  });
});

describe('truncateTime', () => {
  // 粗い精度へ切り替えたら下の桁を捨てる（見えない秒が裏で残らない）
  it('精度より下の桁を切り捨てる', () => {
    expect(truncateTime('23:52:41.123', 'minute')).toBe('23:52');
    expect(truncateTime('23:52:41.123', 'second')).toBe('23:52:41');
    expect(truncateTime('23:52:41.123', 'millisecond')).toBe('23:52:41.123');
  });

  // 切り替えただけで値が変わると「変更あり」になり、触っていない日時を送ってしまう
  it('細かい精度へは値を変えない（0 の桁を足さない）', () => {
    expect(truncateTime('23:52', 'second')).toBe('23:52');
    expect(truncateTime('23:52', 'millisecond')).toBe('23:52');
    expect(truncateTime('23:52:41', 'millisecond')).toBe('23:52:41');
  });

  it('空は空のまま', () => {
    expect(truncateTime('', 'second')).toBe('');
  });
});

describe('toAcquiredAtInput', () => {
  // 購入日の API は「YYYY-MM-DD（時刻不明）」か「オフセット付きの ISO（時刻あり）」だけを受ける
  it('時刻が無ければ日付だけ（時刻不明として送る）', () => {
    expect(toAcquiredAtInput('2024-12-01')).toBe('2024-12-01');
  });

  it('時刻があれば端末の TZ の時刻として UTC の ISO（ミリ秒まで）', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(toAcquiredAtInput('2024-12-01 23:30:15.123')).toBe('2024-12-01T14:30:15.123Z');
    vi.stubEnv('TZ', 'America/New_York');
    expect(toAcquiredAtInput('2024-12-01 23:30')).toBe('2024-12-02T04:30:00.000Z');
  });

  it('空なら undefined（省略してサーバの今にする）', () => {
    expect(toAcquiredAtInput('')).toBeUndefined();
  });
});

// 採録の購入日は「YYYY-MM-DD（時刻不明）」か「オフセット付きの日時」のどちらかで届く
describe('purchaseFormValueOf', () => {
  it('日付だけなら日付だけ（時刻を作らない）', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(purchaseFormValueOf('2026-03-01')).toBe('2026-03-01');
  });

  it('日時なら端末の TZ のフォームの値', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(purchaseFormValueOf('2026-03-01T04:24:05.000Z')).toBe('2026-03-01 13:24:05');
  });
});

describe('formatPurchaseDay', () => {
  it('日付だけなら暦の日付（西の端末でも同じ日付）', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(formatPurchaseDay('2026-03-01')).toBe('2026/03/01');
  });

  it('日時なら端末の TZ の日付', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(formatPurchaseDay('2026-02-28T15:30:00.000Z')).toBe('2026/03/01');
  });

  it('壊れた値は空', () => {
    expect(formatPurchaseDay('abc')).toBe('');
  });
});
