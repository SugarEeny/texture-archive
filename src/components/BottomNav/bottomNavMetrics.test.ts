import { describe, it, expect } from 'vitest';
import { BOTTOM_NAV_GAP_CLASS, BOTTOM_NAV_HEIGHT_VAR } from './bottomNavMetrics';

describe('BOTTOM_NAV_GAP_CLASS', () => {
  it('本文の下余白は margin で空ける（padding にすると死角になる）', () => {
    expect(BOTTOM_NAV_GAP_CLASS.startsWith('mb-')).toBe(true);
    expect(BOTTOM_NAV_GAP_CLASS).not.toMatch(/\bp[btxy]?-/);
  });

  it('高さはバー本体と同じ CSS 変数から取る（数値の二重管理を作らない）', () => {
    expect(BOTTOM_NAV_GAP_CLASS).toContain(`var(${BOTTOM_NAV_HEIGHT_VAR})`);
  });
});
