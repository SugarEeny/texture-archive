import { describe, expect, it } from 'vitest';
import { reconnectDelay } from './reconnectDelay';

describe('reconnectDelay', () => {
  it.each([
    [0, 2000],
    [1, 4000],
    [2, 8000],
    [3, 16000],
    [4, 32000],
    [5, 60000],
    [6, 60000],
    [100, 60000]
  ])('attempt %i は %i ms', (attempt, ms) => {
    expect(reconnectDelay(attempt)).toBe(ms);
  });

  it('負数は 0 回目として扱う', () => {
    expect(reconnectDelay(-3)).toBe(2000);
  });
});
