import { describe, it, expect } from 'vitest';
import { cycleZoomMode } from './zoomModeCycle';

describe('cycleZoomMode', () => {
  it('fit → fit-width', () => {
    expect(cycleZoomMode('fit')).toBe('fit-width');
  });
  it('fit-width → dot', () => {
    expect(cycleZoomMode('fit-width')).toBe('dot');
  });
  it('dot → fit', () => {
    expect(cycleZoomMode('dot')).toBe('fit');
  });
  it('custom → fit', () => {
    expect(cycleZoomMode('custom')).toBe('fit');
  });
});
