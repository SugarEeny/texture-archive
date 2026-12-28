// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  isViewableContentType,
  computeTotalPages,
  resolvePageLocation,
  type ViewerContentLike
} from './viewerPaging';

const DATA_DIR = '/data';

const mangaContent: ViewerContentLike = {
  contentTypeId: 'manga',
  path: 'abs/foo',
  contentFiles: [{ fileIndex: 0, fileName: 'x.cbz', length: 5 }]
};

const imageContent: ViewerContentLike = {
  contentTypeId: 'image',
  path: 'abs/bar',
  contentFiles: [
    { fileIndex: 0, fileName: '01.png', length: null },
    { fileIndex: 1, fileName: '02.png', length: null },
    { fileIndex: 2, fileName: '03.png', length: null }
  ]
};

describe('isViewableContentType', () => {
  it.each(['manga', 'cg', 'image'])('"%s" → true', (id) => {
    expect(isViewableContentType(id)).toBe(true);
  });

  it.each(['video', 'voice', 'audio', 'novel', 'game', 'other', ''])('"%s" → false', (id) => {
    expect(isViewableContentType(id)).toBe(false);
  });
});

describe('computeTotalPages', () => {
  it('manga: contentFiles[0].length を返す', () => {
    expect(computeTotalPages(mangaContent)).toBe(5);
  });

  it('cg: contentFiles[0].length を返す', () => {
    const cg: ViewerContentLike = {
      ...mangaContent,
      contentTypeId: 'cg',
      contentFiles: [{ fileIndex: 0, fileName: 'cg.cbz', length: 12 }]
    };
    expect(computeTotalPages(cg)).toBe(12);
  });

  it('image: contentFiles.length を返す', () => {
    expect(computeTotalPages(imageContent)).toBe(3);
  });

  it('manga で length が null → 0', () => {
    const c: ViewerContentLike = {
      ...mangaContent,
      contentFiles: [{ fileIndex: 0, fileName: 'x.cbz', length: null }]
    };
    expect(computeTotalPages(c)).toBe(0);
  });

  it('非対応 contentTypeId → 0', () => {
    const c: ViewerContentLike = { ...mangaContent, contentTypeId: 'video' };
    expect(computeTotalPages(c)).toBe(0);
  });
});

describe('resolvePageLocation', () => {
  it('manga ページ 1 → fileIndex=0, entryIndex=0, 正しい absolutePath', () => {
    const loc = resolvePageLocation(mangaContent, 1, DATA_DIR);
    expect(loc).toEqual({
      fileIndex: 0,
      entryIndex: 0,
      absolutePath: '/data/abs/foo/x.cbz'
    });
  });

  it('manga ページ N（最終）→ entryIndex=N-1', () => {
    const loc = resolvePageLocation(mangaContent, 5, DATA_DIR);
    expect(loc.entryIndex).toBe(4);
  });

  it('cg も manga と同じ変換', () => {
    const cg: ViewerContentLike = {
      ...mangaContent,
      contentTypeId: 'cg',
      contentFiles: [{ fileIndex: 0, fileName: 'cg.cbz', length: 3 }]
    };
    const loc = resolvePageLocation(cg, 2, DATA_DIR);
    expect(loc).toEqual({
      fileIndex: 0,
      entryIndex: 1,
      absolutePath: '/data/abs/foo/cg.cbz'
    });
  });

  it('image ページ 2 → fileIndex=1, entryIndex=null, 正しい absolutePath', () => {
    const loc = resolvePageLocation(imageContent, 2, DATA_DIR);
    expect(loc).toEqual({
      fileIndex: 1,
      entryIndex: null,
      absolutePath: '/data/abs/bar/02.png'
    });
  });

  it('image: contentFiles が fileIndex 順不同でも並び替え後の N 番目を返す', () => {
    const c: ViewerContentLike = {
      ...imageContent,
      contentFiles: [
        { fileIndex: 2, fileName: '03.png', length: null },
        { fileIndex: 0, fileName: '01.png', length: null },
        { fileIndex: 1, fileName: '02.png', length: null }
      ]
    };
    const loc = resolvePageLocation(c, 1, DATA_DIR);
    expect(loc.absolutePath).toBe('/data/abs/bar/01.png');
    expect(loc.entryIndex).toBeNull();
  });

  describe('throw 条件', () => {
    it('pageNumber=0 → throw', () => {
      expect(() => resolvePageLocation(mangaContent, 0, DATA_DIR)).toThrow();
    });

    it('pageNumber=totalPages+1 → throw', () => {
      expect(() => resolvePageLocation(mangaContent, 6, DATA_DIR)).toThrow();
    });

    it('非対応 contentTypeId → throw', () => {
      expect(() =>
        resolvePageLocation({ ...mangaContent, contentTypeId: 'video' }, 1, DATA_DIR)
      ).toThrow();
    });

    it('content.path=null → throw', () => {
      expect(() => resolvePageLocation({ ...mangaContent, path: null }, 1, DATA_DIR)).toThrow();
    });

    it('manga で contentFiles が空 → throw', () => {
      expect(() =>
        resolvePageLocation({ ...mangaContent, contentFiles: [] }, 1, DATA_DIR)
      ).toThrow();
    });

    it('image でページ位置の fileName=null → throw', () => {
      const c: ViewerContentLike = {
        ...imageContent,
        contentFiles: [{ fileIndex: 0, fileName: null, length: null }]
      };
      expect(() => resolvePageLocation(c, 1, DATA_DIR)).toThrow();
    });
  });
});
