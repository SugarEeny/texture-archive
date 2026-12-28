import { describe, it, expect } from 'vitest';
import { parseTimeInput, parseSeekTimeInput } from './parseTimeInput';

describe('parseTimeInput', () => {
  it('"1:30" → 90', () => expect(parseTimeInput('1:30')).toBe(90));
  it('"0:00" → 0', () => expect(parseTimeInput('0:00')).toBe(0));
  it('"10:05" → 605', () => expect(parseTimeInput('10:05')).toBe(605));
  it('"1:00:00" → 3600', () => expect(parseTimeInput('1:00:00')).toBe(3600));
  it('"1:30:45" → 5445', () => expect(parseTimeInput('1:30:45')).toBe(5445));
  it('空文字は null', () => expect(parseTimeInput('')).toBeNull());
  it('不正な文字は null', () => expect(parseTimeInput('abc')).toBeNull());
  it('秒が 60 以上は null', () => expect(parseTimeInput('1:60')).toBeNull());
  it('分が 60 以上は null', () => expect(parseTimeInput('1:60:00')).toBeNull());
  it('前後空白をトリムする', () => expect(parseTimeInput(' 2:30 ')).toBe(150));
});

describe('parseSeekTimeInput', () => {
  it('数字だけは秒（"90" → 90）', () => expect(parseSeekTimeInput('90')).toBe(90));
  it('小数の秒（"90.5" → 90.5）', () => expect(parseSeekTimeInput('90.5')).toBe(90.5));
  it('"0" → 0', () => expect(parseSeekTimeInput('0')).toBe(0));
  it('前後空白をトリムする', () => expect(parseSeekTimeInput(' 12 ')).toBe(12));
  it('コロン形式は parseTimeInput に委ねる（"1:30" → 90 / "1:02:03" → 3723）', () => {
    expect(parseSeekTimeInput('1:30')).toBe(90);
    expect(parseSeekTimeInput('1:02:03')).toBe(3723);
  });
  it('秒に小数を含むコロン形式（"12:34.56"）', () => {
    expect(parseSeekTimeInput('12:34.56')).toBeCloseTo(754.56);
  });
  it('空・不正・負・秒 60 以上は null', () => {
    for (const v of ['', 'abc', '-5', '1:60', '1.2.3']) {
      expect(parseSeekTimeInput(v)).toBeNull();
    }
  });
});
