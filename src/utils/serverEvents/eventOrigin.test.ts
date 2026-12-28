import { describe, expect, it } from 'vitest';
import { isOwnOnlyEvent } from './eventOrigin';

describe('isOwnOnlyEvent', () => {
  it('全部自分なら true', () => {
    expect(isOwnOnlyEvent({ origins: ['a', 'a'] }, 'a')).toBe(true);
  });
  it('他人が混ざれば false', () => {
    expect(isOwnOnlyEvent({ origins: ['a', 'b'] }, 'a')).toBe(false);
  });
  it('null（発信元不明）が混ざれば false', () => {
    expect(isOwnOnlyEvent({ origins: ['a', null] }, 'a')).toBe(false);
  });
  it('空配列は false', () => {
    expect(isOwnOnlyEvent({ origins: [] }, 'a')).toBe(false);
  });
  it('origins 無し（古い形 {}）は false', () => {
    expect(isOwnOnlyEvent({}, 'a')).toBe(false);
  });
});
