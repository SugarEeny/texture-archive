import { describe, it, expect } from 'vitest';
import { isPrimaryPointer } from './viewerPointerButton';

describe('isPrimaryPointer', () => {
  it('button=0 は true（左クリック / タッチ / ペン先）', () => {
    expect(isPrimaryPointer(0)).toBe(true);
  });

  it('button=1 は false（中クリック）', () => {
    expect(isPrimaryPointer(1)).toBe(false);
  });

  it('button=2 は false（右クリック）', () => {
    expect(isPrimaryPointer(2)).toBe(false);
  });

  it('button=3 は false（戻るボタン）', () => {
    expect(isPrimaryPointer(3)).toBe(false);
  });

  it('button=4 は false（進むボタン）', () => {
    expect(isPrimaryPointer(4)).toBe(false);
  });
});
