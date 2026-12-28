import { describe, it, expect } from 'vitest';
import { computeRenderScale } from './pdfClient';

describe('computeRenderScale', () => {
  it('長辺が maxLongEdge より大きい場合は縮小する', () => {
    const scale = computeRenderScale(4000, 2048);
    expect(scale).toBeCloseTo(2048 / 4000);
  });

  it('長辺が maxLongEdge と同じ場合は 1.0', () => {
    expect(computeRenderScale(2048, 2048)).toBeCloseTo(1.0);
  });

  it('長辺が maxLongEdge より小さい場合は等倍（拡大しない）', () => {
    expect(computeRenderScale(1024, 2048)).toBeCloseTo(1.0);
  });

  it('allowUpscale=true の場合は拡大する', () => {
    const scale = computeRenderScale(1024, 2048, true);
    expect(scale).toBeCloseTo(2048 / 1024);
  });

  it('longEdge が 0 の場合は 1.0 を返す（ゼロ除算防止）', () => {
    expect(computeRenderScale(0, 2048)).toBeCloseTo(1.0);
  });
});
