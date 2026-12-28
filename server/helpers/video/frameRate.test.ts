// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseFrameRate } from './frameRate';

describe('parseFrameRate', () => {
  it('整数分数 "30/1" を 30 として返す', () => {
    expect(parseFrameRate('30/1')).toBe(30);
  });

  it('NTSC "30000/1001" を 29.97 に丸める', () => {
    expect(parseFrameRate('30000/1001')).toBe(29.97);
  });

  it('"24000/1001" を 23.976 に丸める', () => {
    expect(parseFrameRate('24000/1001')).toBe(23.976);
  });

  it('プレーン数値文字列 "25" を 25 として返す', () => {
    expect(parseFrameRate('25')).toBe(25);
  });

  it('"0/0"（不明）は null', () => {
    expect(parseFrameRate('0/0')).toBeNull();
  });

  it('分母0は null', () => {
    expect(parseFrameRate('30/0')).toBeNull();
  });

  it('分子0は null', () => {
    expect(parseFrameRate('0/1')).toBeNull();
  });

  it('未定義・null・空文字・不正値は null', () => {
    expect(parseFrameRate(undefined)).toBeNull();
    expect(parseFrameRate(null)).toBeNull();
    expect(parseFrameRate('')).toBeNull();
    expect(parseFrameRate('  ')).toBeNull();
    expect(parseFrameRate('abc')).toBeNull();
  });
});
