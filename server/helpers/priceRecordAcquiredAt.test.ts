// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { formatAcquiredAtOutput, parseAcquiredAtInput } from './priceRecordAcquiredAt';

describe('parseAcquiredAtInput', () => {
  // 時刻の分からない購入日は暦の日付として UTC 0 時に置く（作品の日付・契約日と同じ置き方）
  it('日付だけなら UTC 0 時の暦の日付で、時刻不明', () => {
    const r = parseAcquiredAtInput('2024-12-01');
    expect(r?.acquiredAt.toISOString()).toBe('2024-12-01T00:00:00.000Z');
    expect(r?.acquiredTimeKnown).toBe(false);
  });

  it('オフセット付きの日時ならその瞬間で、時刻あり（ミリ秒まで保つ）', () => {
    const z = parseAcquiredAtInput('2024-12-01T14:30:15.123Z');
    expect(z?.acquiredAt.toISOString()).toBe('2024-12-01T14:30:15.123Z');
    expect(z?.acquiredTimeKnown).toBe(true);
    const jst = parseAcquiredAtInput('2024-12-01T23:30:15+09:00');
    expect(jst?.acquiredAt.toISOString()).toBe('2024-12-01T14:30:15.000Z');
    expect(jst?.acquiredTimeKnown).toBe(true);
  });

  // 旧フォームの「YYYY-MM-DD HH:mm」はサーバのプロセスの TZ で解釈され、Docker（UTC）で日付がずれていた
  it('オフセットの無い日時・暦に無い日・壊れた値は null', () => {
    expect(parseAcquiredAtInput('2024-12-01 23:30')).toBeNull();
    expect(parseAcquiredAtInput('2024-12-01T23:30:00')).toBeNull();
    expect(parseAcquiredAtInput('2024-02-30')).toBeNull();
    expect(parseAcquiredAtInput('abc')).toBeNull();
    expect(parseAcquiredAtInput('')).toBeNull();
  });
});

describe('formatAcquiredAtOutput', () => {
  // 入力の形と往復させる（時刻不明は日付だけ・時刻ありは ISO）
  it('時刻不明なら YYYY-MM-DD、時刻ありなら ISO', () => {
    expect(formatAcquiredAtOutput(new Date('2026-03-01T00:00:00.000Z'), false)).toBe('2026-03-01');
    expect(formatAcquiredAtOutput(new Date('2026-03-01T04:24:05.123Z'), true)).toBe(
      '2026-03-01T04:24:05.123Z'
    );
  });
});
