import { describe, it, expect } from 'vitest';
import { resolveBookmarkMark } from './bookmarkMark';

describe('resolveBookmarkMark', () => {
  // --- 単ページ ---
  it('単ページ: marked なら full', () => {
    const result = resolveBookmarkMark([5], 'ltr', (p) => p === 5);
    expect(result).toEqual({ kind: 'full' });
  });

  it('単ページ: marked でなければ none', () => {
    const result = resolveBookmarkMark([5], 'ltr', () => false);
    expect(result).toEqual({ kind: 'none' });
  });

  it('pages 空: none', () => {
    const result = resolveBookmarkMark([], 'ltr', () => true);
    expect(result).toEqual({ kind: 'none' });
  });

  // --- 見開き ---
  it('見開き: 両方 marked → full', () => {
    const result = resolveBookmarkMark([4, 5], 'ltr', () => true);
    expect(result).toEqual({ kind: 'full' });
  });

  it('見開き: 両方 unmarked → none', () => {
    const result = resolveBookmarkMark([4, 5], 'ltr', () => false);
    expect(result).toEqual({ kind: 'none' });
  });

  it('見開き ltr: pages=[4,5] → displayPages=[4,5], 4(left)のみ marked → partial topLeft=true', () => {
    const result = resolveBookmarkMark([4, 5], 'ltr', (p) => p === 4);
    expect(result).toEqual({ kind: 'partial', topLeft: true, topRight: false });
  });

  it('見開き ltr: pages=[4,5] → displayPages=[4,5], 5(right)のみ marked → partial topRight=true', () => {
    const result = resolveBookmarkMark([4, 5], 'ltr', (p) => p === 5);
    expect(result).toEqual({ kind: 'partial', topLeft: false, topRight: true });
  });

  // rtl では displayPages = [5, 4] → left=5, right=4
  it('見開き rtl: pages=[4,5], left表示=5 marked → topLeft=true', () => {
    const result = resolveBookmarkMark([4, 5], 'rtl', (p) => p === 5);
    expect(result).toEqual({ kind: 'partial', topLeft: true, topRight: false });
  });

  it('見開き rtl: pages=[4,5], right表示=4 marked → topRight=true', () => {
    const result = resolveBookmarkMark([4, 5], 'rtl', (p) => p === 4);
    expect(result).toEqual({ kind: 'partial', topLeft: false, topRight: true });
  });

  it('見開き direction=undefined: ltr と同様に扱う', () => {
    const result = resolveBookmarkMark([4, 5], undefined, (p) => p === 4);
    expect(result).toEqual({ kind: 'partial', topLeft: true, topRight: false });
  });
});
