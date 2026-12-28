// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import {
  toStatDay,
  toStatMonth,
  toStatYear,
  statDayParts,
  JST_OFFSET_MINUTES
} from './dayBoundary';

/** JST（UTC+9）の壁時計時刻を UTC のエポックミリ秒へ直す */
const jst = (s: string) => Date.parse(`${s}+09:00`);

const JST_4AM = { tzOffsetMinutes: JST_OFFSET_MINUTES, boundaryHour: 4 };
const JST_MIDNIGHT = { tzOffsetMinutes: JST_OFFSET_MINUTES, boundaryHour: 0 };

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

describe('toStatDay', () => {
  it('境界時刻より前は前日に入れる', () => {
    // 深夜2時の閲覧は「前日の続き」。ここを分けるとストリークが毎晩切れる
    expect(toStatDay(jst('2026-08-14T02:00:00'), JST_4AM)).toBe('2026-08-13');
  });

  it('境界時刻ちょうどから当日になる', () => {
    expect(toStatDay(jst('2026-08-14T04:00:00'), JST_4AM)).toBe('2026-08-14');
    expect(toStatDay(jst('2026-08-14T03:59:59'), JST_4AM)).toBe('2026-08-13');
  });

  it('境界 0 時なら暦どおりに切る', () => {
    expect(toStatDay(jst('2026-08-14T02:00:00'), JST_MIDNIGHT)).toBe('2026-08-14');
    expect(toStatDay(jst('2026-08-13T23:59:59'), JST_MIDNIGHT)).toBe('2026-08-13');
  });

  it('月をまたぐ深夜は前月の末日に入る', () => {
    expect(toStatDay(jst('2026-09-01T01:00:00'), JST_4AM)).toBe('2026-08-31');
  });

  it('UTC（オフセット 0）でも同じ規則で切れる', () => {
    expect(
      toStatDay(Date.parse('2026-08-14T02:00:00Z'), { tzOffsetMinutes: 0, boundaryHour: 4 })
    ).toBe('2026-08-13');
  });

  it('プロセスの TZ に依存しない', () => {
    // 本番は Docker（node:22-alpine）で TZ 未設定＝UTC、開発機は JST。
    // Date の getHours/getDate 系を使うと 9 時間ずれてヒートマップが丸1日ずれる
    const instant = jst('2026-08-14T02:00:00');
    process.env.TZ = 'UTC';
    const asUtc = toStatDay(instant, JST_4AM);
    process.env.TZ = 'Asia/Tokyo';
    const asJst = toStatDay(instant, JST_4AM);
    process.env.TZ = 'America/New_York';
    const asNy = toStatDay(instant, JST_4AM);
    expect(asUtc).toBe('2026-08-13');
    expect(asJst).toBe(asUtc);
    expect(asNy).toBe(asUtc);
  });
});

describe('toStatMonth / toStatYear', () => {
  it('日と同じ境界に従う（月初の深夜は前月）', () => {
    expect(toStatMonth(jst('2026-09-01T01:00:00'), JST_4AM)).toBe('2026-08');
    expect(toStatMonth(jst('2026-09-01T05:00:00'), JST_4AM)).toBe('2026-09');
  });

  it('年始の深夜は前年に入る', () => {
    expect(toStatYear(jst('2027-01-01T01:00:00'), JST_4AM)).toBe('2026');
    expect(toStatYear(jst('2027-01-01T05:00:00'), JST_4AM)).toBe('2027');
  });
});

describe('statDayParts', () => {
  it('曜日と時間帯はローカル時刻で返す（境界シフトは掛けない）', () => {
    // 「深夜2時に読みがち」を出すための軸なので、hour は実際の時計の 2 でなければ意味がない。
    // 一方 day は集計キーなので境界シフト後の 8/13 になる
    const p = statDayParts(jst('2026-08-14T02:00:00'), JST_4AM);
    expect(p.hour).toBe(2);
    expect(p.day).toBe('2026-08-13');
    // 2026-08-14 は金曜
    expect(p.weekday).toBe(5);
  });

  it('日曜を 0 とする', () => {
    // 2026-08-16 は日曜
    const p = statDayParts(jst('2026-08-16T12:00:00'), JST_4AM);
    expect(p.weekday).toBe(0);
    expect(p.hour).toBe(12);
  });
});
