import { describe, it, expect } from 'vitest';
import {
  withItemsMoved,
  withItemsOrder,
  withItemInserted,
  withBookmarkRemoved
} from './bookmarkListItemsState';
import { createMockBookmarkListItem } from '../test-utils/mockBookmarkListDetail';

const items = [1, 2, 3, 4].map((id) =>
  createMockBookmarkListItem({ bookmarkId: id, position: id })
);
const ids = (list: { bookmarkId: number }[]) => list.map((i) => i.bookmarkId);

describe('withItemsMoved', () => {
  it('from を to の位置へ動かし、position を 0 から振り直す', () => {
    const next = withItemsMoved(items, 0, 2);
    expect(ids(next)).toEqual([2, 3, 1, 4]);
    expect(next.map((i) => i.position)).toEqual([0, 1, 2, 3]);
  });

  it('同じ位置・範囲外は同じ配列を返す', () => {
    expect(withItemsMoved(items, 1, 1)).toBe(items);
    expect(withItemsMoved(items, -1, 2)).toBe(items);
    expect(withItemsMoved(items, 0, 9)).toBe(items);
  });
});

describe('withItemsOrder', () => {
  it('id の並びに合わせる。含まれない項目は後ろへ、知らない id は無視する', () => {
    expect(ids(withItemsOrder(items, [3, 99, 1]))).toEqual([3, 1, 2, 4]);
  });
});

describe('withBookmarkRemoved / withItemInserted', () => {
  it('外すと position は詰め直さない（サーバーと同じ）', () => {
    const next = withBookmarkRemoved(items, 2);
    expect(ids(next)).toEqual([1, 3, 4]);
    expect(next.map((i) => i.position)).toEqual([1, 3, 4]);
  });

  it('無い id なら同じ配列を返す', () => {
    expect(withBookmarkRemoved(items, 99)).toBe(items);
  });

  it('外した項目を元の位置へ戻せる（既にあれば何もしない）', () => {
    const removed = items[1];
    const next = withBookmarkRemoved(items, 2);
    expect(ids(withItemInserted(next, removed, 1))).toEqual([1, 2, 3, 4]);
    expect(withItemInserted(items, removed, 1)).toBe(items);
  });
});
