import { describe, it, expect, beforeEach } from 'vitest';
import {
  setContentsListAnchor,
  getContentsListAnchorIndex,
  resetContentsListAnchorForTest
} from './contentsListAnchor';

beforeEach(() => {
  resetContentsListAnchorForTest();
});

describe('contentsListAnchor', () => {
  it('書き込んだ cacheKey と一致する読み出しは index を返す', () => {
    setContentsListAnchor('key-a', 150);
    expect(getContentsListAnchorIndex('key-a')).toBe(150);
  });

  it('cacheKey が一致しなければ null を返す（別の検索条件に前回位置を持ち込まない）', () => {
    setContentsListAnchor('key-a', 150);
    expect(getContentsListAnchorIndex('key-b')).toBeNull();
  });

  it('何も書き込まれていなければ null を返す', () => {
    expect(getContentsListAnchorIndex('key-a')).toBeNull();
  });

  it('同じ cacheKey への再書き込みは値を上書きする（スクロール継続の追従）', () => {
    setContentsListAnchor('key-a', 150);
    setContentsListAnchor('key-a', 300);
    expect(getContentsListAnchorIndex('key-a')).toBe(300);
  });

  it('別の cacheKey への書き込みは前の値を消し、以前の cacheKey は読めなくなる', () => {
    setContentsListAnchor('key-a', 150);
    setContentsListAnchor('key-b', 10);
    expect(getContentsListAnchorIndex('key-a')).toBeNull();
    expect(getContentsListAnchorIndex('key-b')).toBe(10);
  });
});
