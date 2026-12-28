import { describe, it, expect } from 'vitest';
import { frameStartMs } from './frameStartMs';

describe('frameStartMs', () => {
  it('表示中フレームの先頭（t 以前の最後のフレーム）の ms にそろえる', () => {
    // 30fps: フレーム 3 = 100ms。0.1234s はフレーム 3 の中
    expect(frameStartMs(0.1234, 30)).toBe(100);
    // 25fps: フレーム 2 = 80ms
    expect(frameStartMs(0.095, 25)).toBe(80);
  });

  it('フレーム境界ちょうどは浮動小数誤差で 1 つ前に落ちない', () => {
    // 0.3 * 30 = 8.999999999999998 になる
    expect(frameStartMs(0.3, 30)).toBe(300);
    expect(frameStartMs(1.1, 10)).toBe(1100);
  });

  it('fps 不明（null / undefined / 0 / NaN）は従来どおり四捨五入の ms', () => {
    expect(frameStartMs(12.3456, null)).toBe(12346);
    expect(frameStartMs(12.3456, undefined)).toBe(12346);
    expect(frameStartMs(12.3456, 0)).toBe(12346);
    expect(frameStartMs(12.3456, NaN)).toBe(12346);
  });

  it('負の時刻は 0', () => {
    expect(frameStartMs(-1, 30)).toBe(0);
    expect(frameStartMs(-1, null)).toBe(0);
  });
});
