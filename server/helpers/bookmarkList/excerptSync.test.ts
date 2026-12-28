import { describe, it, expect } from 'vitest';
import { pickExcerptUpdates } from './excerptSync';

describe('pickExcerptUpdates', () => {
  const row = (listId: number, bookmarkId: number, excerpt: string | null, c: string | null) => ({
    listId,
    bookmarkId,
    excerpt,
    chapterTitle: c
  });

  it('両方同じ行は除く', () => {
    expect(
      pickExcerptUpdates(
        [row(1, 10, 'a', 'c')],
        [{ bookmarkId: 10, excerpt: 'a', chapterTitle: 'c' }]
      )
    ).toEqual([]);
  });

  it('抜粋か章名のどちらかが違えば返す（null への変更も）', () => {
    const rows = [row(1, 10, 'a', 'c'), row(1, 11, 'a', 'c')];
    const out = pickExcerptUpdates(rows, [
      { bookmarkId: 10, excerpt: 'b', chapterTitle: 'c' },
      { bookmarkId: 11, excerpt: 'a', chapterTitle: null }
    ]);
    expect(out).toEqual([row(1, 10, 'b', 'c'), row(1, 11, 'a', null)]);
  });

  it('同じブックマークが複数リストにあれば全部返す・届いていない行は返さない', () => {
    const out = pickExcerptUpdates(
      [row(1, 10, 'a', null), row(2, 10, 'a', null), row(1, 99, 'z', null)],
      [{ bookmarkId: 10, excerpt: 'b', chapterTitle: null }]
    );
    expect(out.map((r) => r.listId)).toEqual([1, 2]);
  });
});
