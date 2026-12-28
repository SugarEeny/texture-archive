import { describe, it, expect } from 'vitest';
import { valueFromRotatedPointer } from './rotatedSliderValue';

const rect = { left: 100, top: 20, width: 40, height: 200 };
const base = { rect, min: 0, max: 100, step: 1, rtl: false };

describe('valueFromRotatedPointer', () => {
  it('rotation 0 は clientX を使う（rect.width 基準）', () => {
    expect(valueFromRotatedPointer({ ...base, rotation: 0, clientX: 120, clientY: 999 })).toBe(50);
  });
  it('rotation 90 は clientY を使い、上端が最小・下端が最大', () => {
    const p = { ...base, rotation: 90 as const, clientX: 0 };
    expect(valueFromRotatedPointer({ ...p, clientY: 20 })).toBe(0);
    expect(valueFromRotatedPointer({ ...p, clientY: 120 })).toBe(50);
    expect(valueFromRotatedPointer({ ...p, clientY: 220 })).toBe(100);
  });
  it('rtl は反転する', () => {
    const p = { ...base, rotation: 90 as const, clientX: 0, rtl: true };
    expect(valueFromRotatedPointer({ ...p, clientY: 20 })).toBe(100);
    expect(valueFromRotatedPointer({ ...p, clientY: 70 })).toBe(75);
  });
  it('端を越えてもクランプする', () => {
    const p = { ...base, rotation: 90 as const, clientX: 0 };
    expect(valueFromRotatedPointer({ ...p, clientY: -500 })).toBe(0);
    expect(valueFromRotatedPointer({ ...p, clientY: 900 })).toBe(100);
  });
  it('step に丸める（小数の誤差も出さない）', () => {
    const p = { ...base, rotation: 90 as const, clientX: 0, max: 1, step: 0.05 };
    expect(valueFromRotatedPointer({ ...p, clientY: 20 + 200 * 0.33 })).toBe(0.35);
  });
  it('min が 0 でないときは min 起点で丸める', () => {
    const p = { ...base, rotation: 90 as const, clientX: 0, min: 10, max: 20, step: 3 };
    expect(valueFromRotatedPointer({ ...p, clientY: 20 + 200 * 0.5 })).toBe(16);
  });
});
