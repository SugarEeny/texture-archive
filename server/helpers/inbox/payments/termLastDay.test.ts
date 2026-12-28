// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { termLastDay } from './termLastDay';

describe('termLastDay: rolling（開始日を起点に件数ぶん先の日の前日）', () => {
  it('1/10 起点 3 件 → 4/9', () => {
    expect(
      termLastDay('rolling', { startDay: '2026-01-10', lastPaidDay: '2026-03-10', months: 3 })
    ).toBe('2026-04-09');
  });

  it('1/31 起点 3 件 → 4/29（月末アンカーを保つ）', () => {
    expect(
      termLastDay('rolling', { startDay: '2026-01-31', lastPaidDay: '2026-03-31', months: 3 })
    ).toBe('2026-04-29');
  });
});

describe('termLastDay: monthEnd（最後の決済の月の月末）', () => {
  const last = (lastPaidDay: string) =>
    termLastDay('monthEnd', { startDay: '2025-01-15', lastPaidDay, months: 3 });

  it('31 日の月', () => {
    expect(last('2026-07-01')).toBe('2026-07-31');
  });
  it('30 日の月', () => {
    expect(last('2026-09-15')).toBe('2026-09-30');
  });
  it('2 月（平年）は 28 日', () => {
    expect(last('2026-02-03')).toBe('2026-02-28');
  });
  it('2 月（うるう年）は 29 日', () => {
    expect(last('2024-02-03')).toBe('2024-02-29');
  });
  it('12 月は 31 日（年をまたがない）', () => {
    expect(last('2026-12-20')).toBe('2026-12-31');
  });
  it('開始日や件数には依らない', () => {
    expect(
      termLastDay('monthEnd', { startDay: '2026-01-31', lastPaidDay: '2026-03-31', months: 3 })
    ).toBe('2026-03-31');
  });
});
