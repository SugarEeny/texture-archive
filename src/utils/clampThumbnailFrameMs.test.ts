import { describe, it, expect } from 'vitest';
import { clampThumbnailFrameMs } from './clampThumbnailFrameMs';

describe('clampThumbnailFrameMs', () => {
  it('長さの半分以内ならそのまま・超えるなら半分（切り捨て）', () => {
    expect(clampThumbnailFrameMs(3000, 100_000)).toBe(3000);
    expect(clampThumbnailFrameMs(3000, 4001)).toBe(2000);
  });

  it('長さ不明（null / undefined / NaN / 0 / 負）は offsetMs のまま', () => {
    expect(clampThumbnailFrameMs(3000, null)).toBe(3000);
    expect(clampThumbnailFrameMs(3000, undefined)).toBe(3000);
    expect(clampThumbnailFrameMs(3000, NaN)).toBe(3000);
    expect(clampThumbnailFrameMs(3000, 0)).toBe(3000);
    expect(clampThumbnailFrameMs(3000, -5)).toBe(3000);
  });

  it('負の offsetMs は 0', () => {
    expect(clampThumbnailFrameMs(-10, 1000)).toBe(0);
    expect(clampThumbnailFrameMs(-10, null)).toBe(0);
  });
});
