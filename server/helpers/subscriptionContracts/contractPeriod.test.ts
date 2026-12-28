import { describe, it, expect } from 'vitest';
import {
  dayAfter,
  dayBefore,
  isValidPeriod,
  periodIncludes,
  periodsOverlap
} from './contractPeriod';

describe('dayBefore / dayAfter', () => {
  it.each([
    ['2026-10-02', '2026-10-01'],
    ['2026-10-01', '2026-09-30'],
    ['2026-01-01', '2025-12-31'],
    // うるう年と平年の 3 月 1 日（月末の日数を取り違えると 1 日ずれる）
    ['2024-03-01', '2024-02-29'],
    ['2026-03-01', '2026-02-28']
  ])('%s の前日は %s、その翌日は元に戻る', (day, before) => {
    expect(dayBefore(day)).toBe(before);
    expect(dayAfter(before)).toBe(day);
  });

  it('年末の翌日は翌年の元日', () => {
    expect(dayAfter('2025-12-31')).toBe('2026-01-01');
  });
});

describe('periodIncludes（終了日は最後に有効な日を含む）', () => {
  const p = { startedAt: '2026-07-15', endedAt: '2026-09-30' };

  it.each([
    ['2026-07-14', false],
    ['2026-07-15', true],
    ['2026-09-30', true],
    ['2026-10-01', false]
  ])('%s は %s', (day, expected) => {
    expect(periodIncludes(p, day)).toBe(expected);
  });

  it('終了日が null なら開始日以降はずっと含む', () => {
    expect(periodIncludes({ startedAt: '2026-07-15', endedAt: null }, '2999-01-01')).toBe(true);
  });
});

describe('periodsOverlap', () => {
  const a = { startedAt: '2026-01-01', endedAt: '2026-03-31' };

  it('同じ日に終わって始まる期間は重なる（その日は両方が有効）', () => {
    expect(periodsOverlap(a, { startedAt: '2026-03-31', endedAt: null })).toBe(true);
  });

  it('翌日に始まる期間は重ならない', () => {
    expect(periodsOverlap(a, { startedAt: '2026-04-01', endedAt: null })).toBe(false);
  });

  it('前に終わる期間とは重ならない（向きによらない）', () => {
    const before = { startedAt: '2025-10-01', endedAt: '2025-12-31' };
    expect(periodsOverlap(a, before)).toBe(false);
    expect(periodsOverlap(before, a)).toBe(false);
  });

  it('継続中（null）どうしは重なる', () => {
    expect(
      periodsOverlap(
        { startedAt: '2026-01-01', endedAt: null },
        { startedAt: '2027-01-01', endedAt: null }
      )
    ).toBe(true);
  });
});

describe('isValidPeriod', () => {
  it('開始日と同じ終了日は 1 日の契約として有効', () => {
    expect(isValidPeriod('2026-07-15', '2026-07-15')).toBe(true);
  });

  it('開始日より前の終了日は無効', () => {
    expect(isValidPeriod('2026-07-15', '2026-07-14')).toBe(false);
  });

  it('終了日が null（継続中）は有効', () => {
    expect(isValidPeriod('2026-07-15', null)).toBe(true);
  });
});
