// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseClientId } from './clientId.js';

const ID = '123e4567-e89b-12d3-a456-426614174000';

describe('parseClientId', () => {
  it('UUID はそのまま返し、大文字は小文字にする', () => {
    expect(parseClientId(ID)).toBe(ID);
    expect(parseClientId(ID.toUpperCase())).toBe(ID);
  });

  it.each([
    ['未指定', undefined],
    ['空文字', ''],
    ['文字列以外', 123],
    ['配列', [ID]],
    ['UUID でない', 'abc'],
    ['前後に余計な文字', ` ${ID}`],
    ['重複ヘッダー（カンマ連結）', `${ID}, ${ID}`]
  ])('%s は null', (_label, raw) => {
    expect(parseClientId(raw)).toBeNull();
  });
});
