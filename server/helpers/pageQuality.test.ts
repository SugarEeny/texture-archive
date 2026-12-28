import { describe, it, expect } from 'vitest';
import { parsePageQuality, PAGE_QUALITY_LONG_EDGE } from './pageQuality';

describe('parsePageQuality', () => {
  it("'light' → light", () => expect(parsePageQuality('light')).toBe('light'));
  it("'thumb' → thumb", () => expect(parsePageQuality('thumb')).toBe('thumb'));

  it.each([['high'], ['low'], ['medium'], ['foo'], [''], [undefined], [null], [0], [123], [{}]])(
    '不明な値 %s は original にフォールバック',
    (input) => {
      expect(parsePageQuality(input)).toBe('original');
    }
  );
});

describe('PAGE_QUALITY_LONG_EDGE', () => {
  it('thumb は 256', () => expect(PAGE_QUALITY_LONG_EDGE.thumb).toBe(256));
  it('light は 2048', () => expect(PAGE_QUALITY_LONG_EDGE.light).toBe(2048));
  it('original は null（変換なし）', () => expect(PAGE_QUALITY_LONG_EDGE.original).toBeNull());
});
