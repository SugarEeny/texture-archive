// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { pageMapKey, buildPageMap } from './pageMap';
import type { ViewerContentLike } from './viewerPaging';

const CBZ_CONTENT: ViewerContentLike = {
  contentTypeId: 'manga',
  path: 'test/1',
  contentFiles: [{ fileIndex: 0, fileName: '1.cbz', length: 3 }]
};

const IMAGE_CONTENT: ViewerContentLike = {
  contentTypeId: 'image',
  path: 'test/2',
  contentFiles: [
    { fileIndex: 0, fileName: 'a.jpg', length: null },
    { fileIndex: 1, fileName: 'b.jpg', length: null }
  ]
};

describe('pageMapKey', () => {
  it('entryIndex をそのまま使い、null は "null" になる', () => {
    expect(pageMapKey(0, 3)).toBe('0:3');
    expect(pageMapKey(2, null)).toBe('2:null');
  });
});

describe('buildPageMap', () => {
  it('cbz（entryIndex 有）は fileIndex 固定・entryIndex がページ番号-1 に対応する', () => {
    const map = buildPageMap(CBZ_CONTENT, 3, '/tmp/test-data');
    expect(map.get('0:0')).toBe(1);
    expect(map.get('0:1')).toBe(2);
    expect(map.get('0:2')).toBe(3);
    expect(map.size).toBe(3);
  });

  it('image（entryIndex = null）は fileIndex 昇順がページ番号に対応する', () => {
    const map = buildPageMap(IMAGE_CONTENT, 2, '/tmp/test-data');
    expect(map.get('0:null')).toBe(1);
    expect(map.get('1:null')).toBe(2);
    expect(map.size).toBe(2);
  });

  it('渡された totalPages が実際のページ数を超えても、解決できない範囲は無い', () => {
    const map = buildPageMap(CBZ_CONTENT, 5, '/tmp/test-data');
    expect(map.size).toBe(3);
    expect(map.has('0:3')).toBe(false);
    expect(map.has('0:4')).toBe(false);
  });
});
