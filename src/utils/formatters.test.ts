import { describe, it, expect } from 'vitest';
import { formatDateTimeForDisplay } from './formatters';

describe('formatDateTimeForDisplay', () => {
  it('ISO 8601 をローカル時刻の YYYY/MM/DD HH:mm にする', () => {
    const d = new Date(2026, 8, 4, 9, 5); // ローカル 2026-09-04 09:05
    expect(formatDateTimeForDisplay(d.toISOString())).toBe('2026/09/04 09:05');
  });

  it('空・null・解釈できない文字列は 未設定', () => {
    expect(formatDateTimeForDisplay(null)).toBe('未設定');
    expect(formatDateTimeForDisplay('')).toBe('未設定');
    expect(formatDateTimeForDisplay('not-a-date')).toBe('未設定');
  });
});
