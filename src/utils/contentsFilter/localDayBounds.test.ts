import { describe, it, expect } from 'vitest';
import { localDayStartIso, localNextDayStartIso } from './localDayBounds';

/** ISO の瞬間を端末のタイムゾーンで読んだ「年-月-日 時:分」 */
function localParts(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// 端末のタイムゾーンでの 0 時を UTC の瞬間にして API へ添える。テストは実行環境の TZ に依らないよう、
// 返した瞬間を端末のタイムゾーンで読み戻して確かめる
describe('localDayBounds', () => {
  it('localDayStartIso は端末のタイムゾーンでのその日の 0 時', () => {
    expect(localParts(localDayStartIso('2024-06-01')!)).toBe('2024-06-01 00:00');
  });

  it('localNextDayStartIso は翌日の 0 時（月末・年末・うるう年をまたぐ）', () => {
    expect(localParts(localNextDayStartIso('2024-06-30')!)).toBe('2024-07-01 00:00');
    expect(localParts(localNextDayStartIso('2024-12-31')!)).toBe('2025-01-01 00:00');
    expect(localParts(localNextDayStartIso('2024-02-28')!)).toBe('2024-02-29 00:00');
  });

  it('YYYY-MM-DD でない値は null', () => {
    expect(localDayStartIso('2024/06/01')).toBeNull();
    expect(localNextDayStartIso('')).toBeNull();
    expect(localDayStartIso('2024-02-30')).toBeNull();
  });
});
