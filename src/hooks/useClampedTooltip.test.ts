import { describe, it, expect } from 'vitest';
import { computeClampedPx } from './useClampedTooltip';

// barW=200, tipW=40, EDGE_MARGIN=4 → clamp range [24, 176]
describe('computeClampedPx', () => {
  it('中間位置 (30%) → 60px', () => {
    expect(computeClampedPx(200, 40, 30)).toBe(60);
  });

  it('0% → 左端クランプ (24px)', () => {
    expect(computeClampedPx(200, 40, 0)).toBe(24);
  });

  it('100% → 右端クランプ (176px)', () => {
    expect(computeClampedPx(200, 40, 100)).toBe(176);
  });
});
