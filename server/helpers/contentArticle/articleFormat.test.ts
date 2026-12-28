// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { articleFormatOf } from './articleFormat';

describe('articleFormatOf', () => {
  it('md を返す', () => expect(articleFormatOf('article.md')).toBe('md'));
  it('大文字の拡張子も受ける', () => {
    expect(articleFormatOf('A.HTML')).toBe('html');
    expect(articleFormatOf('a.Md')).toBe('md');
  });
  it('対象外は null', () => {
    expect(articleFormatOf('a.txt')).toBeNull();
    expect(articleFormatOf('md')).toBeNull();
    expect(articleFormatOf('a.')).toBeNull();
  });
  it('null / undefined / 空は null', () => {
    expect(articleFormatOf(null)).toBeNull();
    expect(articleFormatOf(undefined)).toBeNull();
    expect(articleFormatOf('')).toBeNull();
  });
});
