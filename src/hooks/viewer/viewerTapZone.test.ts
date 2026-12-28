import { describe, it, expect } from 'vitest';
import { computeTapZone, computeTapZoneVertical, TAP_SIDE_RATIO } from './viewerTapZone';

describe('computeTapZone', () => {
  const W = 600;
  // 境界: 100 (1/6) と 500 (5/6)

  it('x=0 は left', () => {
    expect(computeTapZone(0, W)).toBe('left');
  });

  it('x が左境界より1px手前は left', () => {
    expect(computeTapZone(W * TAP_SIDE_RATIO - 1, W)).toBe('left');
  });

  it('x が左境界ちょうどは center', () => {
    expect(computeTapZone(W * TAP_SIDE_RATIO, W)).toBe('center');
  });

  it('x が中央は center', () => {
    expect(computeTapZone(W / 2, W)).toBe('center');
  });

  it('x が右境界より1px手前は center', () => {
    expect(computeTapZone(W * (1 - TAP_SIDE_RATIO) - 1, W)).toBe('center');
  });

  it('x が右境界ちょうどは right', () => {
    expect(computeTapZone(W * (1 - TAP_SIDE_RATIO), W)).toBe('right');
  });

  it('x=width は right', () => {
    expect(computeTapZone(W, W)).toBe('right');
  });
});

describe('computeTapZoneVertical', () => {
  const H = 600;
  // 境界: 100 (1/6) と 500 (5/6)

  it('y=0 は top', () => {
    expect(computeTapZoneVertical(0, H)).toBe('top');
  });

  it('y が上境界より1px手前は top', () => {
    expect(computeTapZoneVertical(H * TAP_SIDE_RATIO - 1, H)).toBe('top');
  });

  it('y が上境界ちょうどは center', () => {
    expect(computeTapZoneVertical(H * TAP_SIDE_RATIO, H)).toBe('center');
  });

  it('y が中央は center', () => {
    expect(computeTapZoneVertical(H / 2, H)).toBe('center');
  });

  it('y が下境界より1px手前は center', () => {
    expect(computeTapZoneVertical(H * (1 - TAP_SIDE_RATIO) - 1, H)).toBe('center');
  });

  it('y が下境界ちょうどは bottom', () => {
    expect(computeTapZoneVertical(H * (1 - TAP_SIDE_RATIO), H)).toBe('bottom');
  });

  it('y=height は bottom', () => {
    expect(computeTapZoneVertical(H, H)).toBe('bottom');
  });
});
