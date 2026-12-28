import { describe, it, expect } from 'vitest';
import { dropHiddenForViewer } from './visibility';

const row = (bookmarkId: number, unavailable: 'deleted' | 'hidden' | null) => ({
  bookmarkId,
  unavailable
});

describe('dropHiddenForViewer', () => {
  const rows = [row(1, null), row(2, 'hidden'), row(3, 'deleted'), row(4, 'hidden')];

  it('持ち主には何も落とさず、hiddenCount は 0', () => {
    expect(dropHiddenForViewer(rows, true)).toEqual({ items: rows, hiddenCount: 0 });
  });

  it('他人には hidden の行だけを落として数える（deleted は欠番の行として残す）', () => {
    const r = dropHiddenForViewer(rows, false);
    expect(r.items.map((i) => i.bookmarkId)).toEqual([1, 3]);
    expect(r.hiddenCount).toBe(2);
  });

  it('落とすものが無ければ 0', () => {
    expect(dropHiddenForViewer([row(1, null)], false)).toEqual({
      items: [row(1, null)],
      hiddenCount: 0
    });
  });
});
