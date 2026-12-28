import { describe, it, expect } from 'vitest';
import { resolveViewerSurface, VIEWER_SURFACE_BREAKPOINT } from './viewerSurface';

describe('resolveViewerSurface', () => {
  it('0px → sp', () => {
    expect(resolveViewerSurface(0)).toBe('sp');
  });

  it('閾値 -1 (1023px) → sp', () => {
    expect(resolveViewerSurface(VIEWER_SURFACE_BREAKPOINT - 1)).toBe('sp');
  });

  it('閾値ちょうど (1024px) → pc', () => {
    expect(resolveViewerSurface(VIEWER_SURFACE_BREAKPOINT)).toBe('pc');
  });

  it('閾値 +1 (1025px) → pc', () => {
    expect(resolveViewerSurface(VIEWER_SURFACE_BREAKPOINT + 1)).toBe('pc');
  });

  it('典型的なモバイル幅 390px → sp', () => {
    expect(resolveViewerSurface(390)).toBe('sp');
  });

  it('典型的なデスクトップ幅 1440px → pc', () => {
    expect(resolveViewerSurface(1440)).toBe('pc');
  });
});
