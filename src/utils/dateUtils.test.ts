import { describe, it, expect } from 'vitest';
import { formatDateISO } from './dateUtils';

describe('formatDateISO', () => {
  it('null は null を返す', () => {
    expect(formatDateISO(null)).toBeNull();
  });

  it('undefined は null を返す', () => {
    expect(formatDateISO(undefined)).toBeNull();
  });

  it('空文字は null を返す', () => {
    expect(formatDateISO('')).toBeNull();
  });

  it('ISO 8601 文字列を YYYY-MM-DD に変換', () => {
    expect(formatDateISO('2024-04-15T12:30:00.000Z')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('既に YYYY-MM-DD 形式の文字列はそのまま返す', () => {
    expect(formatDateISO('2024-04-15')).toBe('2024-04-15');
  });

  it('不正な文字列は null を返す', () => {
    expect(formatDateISO('not-a-date')).toBeNull();
  });
});
