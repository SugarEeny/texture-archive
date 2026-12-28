import { describe, it, expect } from 'vitest';
import { isAbortError } from './abortError';

describe('isAbortError', () => {
  it('DOMException の AbortError を中断とみなす（jsdom では instanceof Error が false）', () => {
    expect(isAbortError(new DOMException('cancelled', 'AbortError'))).toBe(true);
  });

  it('name が AbortError のオブジェクトも中断とみなす', () => {
    expect(isAbortError({ name: 'AbortError' })).toBe(true);
  });

  it.each([new Error('x'), new TypeError('failed to fetch'), null, undefined, 'AbortError'])(
    '%s は中断ではない',
    (value) => {
      expect(isAbortError(value)).toBe(false);
    }
  );
});
