import { describe, it, expect } from 'vitest';
import { parseNullableBoolean } from './parseNullableBoolean';
import { HttpError } from './HttpError';

describe('parseNullableBoolean', () => {
  it.each([true, false, null, undefined])('%s はそのまま返す', (v) => {
    expect(parseNullableBoolean(v, 'adult')).toBe(v);
  });

  it.each(['yes', 'true', 0, 1, {}, []])('%j は 400 にする', (v) => {
    let caught: unknown;
    try {
      parseNullableBoolean(v, 'adult');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(HttpError);
    expect((caught as HttpError).status).toBe(400);
    expect((caught as HttpError).message).toBe('adult は true / false / null で指定してください');
  });
});
