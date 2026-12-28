import { describe, it, expect } from 'vitest';
import { resolveAutoQuality } from './pageQualityAuto';

describe('resolveAutoQuality', () => {
  it.each([
    [0, 'light'],
    [639, 'light'],
    [1023, 'light'],
    [1024, 'original'],
    [1440, 'original'],
    [1920, 'original']
  ])('viewport %i → %s', (width, expected) => {
    expect(resolveAutoQuality(width)).toBe(expected);
  });
});
