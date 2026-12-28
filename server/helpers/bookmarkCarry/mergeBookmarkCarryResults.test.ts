import { describe, expect, it } from 'vitest';
import { mergeBookmarkCarryResults } from './mergeBookmarkCarryResults';
import {
  BOOKMARK_CARRY_ITEMS_LIMIT,
  type BookmarkCarryItem,
  type BookmarkCarryResult
} from './bookmarkCarryTypes';

function item(bookmarkId: number): BookmarkCarryItem {
  return {
    contentId: 1,
    bookmarkId,
    kind: 'page',
    fileIndex: 0,
    positionStart: bookmarkId,
    positionEnd: null,
    comment: null,
    outcome: 'match',
    reason: 'hash'
  };
}

function result(over: Partial<BookmarkCarryResult> = {}): BookmarkCarryResult {
  return {
    carried: { sameName: 0, hash: 0, singleFile: 0 },
    deleted: 0,
    deletedItems: [],
    carriedItems: [],
    others: { carried: 0, deleted: 0 },
    ...over
  };
}

describe('mergeBookmarkCarryResults', () => {
  it('空配列なら null', () => {
    expect(mergeBookmarkCarryResults([])).toBeNull();
  });

  it('1 件ならそのまま同じ内容', () => {
    const r = result({ deleted: 2, deletedItems: [item(1)] });
    expect(mergeBookmarkCarryResults([r])).toEqual(r);
  });

  it('件数は足し算し、items は順につなぐ', () => {
    const a = result({
      carried: { sameName: 1, hash: 2, singleFile: 0 },
      deleted: 1,
      carriedItems: [item(1)],
      deletedItems: [item(2)],
      others: { carried: 1, deleted: 0 }
    });
    const b = result({
      carried: { sameName: 0, hash: 1, singleFile: 3 },
      deleted: 2,
      carriedItems: [item(3)],
      deletedItems: [item(4), item(5)],
      others: { carried: 2, deleted: 4 }
    });
    const m = mergeBookmarkCarryResults([a, b]);
    expect(m?.carried).toEqual({ sameName: 1, hash: 3, singleFile: 3 });
    expect(m?.deleted).toBe(3);
    expect(m?.others).toEqual({ carried: 3, deleted: 4 });
    expect(m?.carriedItems.map((i) => i.bookmarkId)).toEqual([1, 3]);
    expect(m?.deletedItems.map((i) => i.bookmarkId)).toEqual([2, 4, 5]);
  });

  it('items は上限までで切る（件数は切らない）', () => {
    const many = Array.from({ length: BOOKMARK_CARRY_ITEMS_LIMIT }, (_, i) => item(i));
    const m = mergeBookmarkCarryResults([
      result({ deleted: BOOKMARK_CARRY_ITEMS_LIMIT, deletedItems: many }),
      result({ deleted: 1, deletedItems: [item(999)] })
    ]);
    expect(m?.deleted).toBe(BOOKMARK_CARRY_ITEMS_LIMIT + 1);
    expect(m?.deletedItems).toHaveLength(BOOKMARK_CARRY_ITEMS_LIMIT);
  });
});
