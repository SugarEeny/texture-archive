import { describe, expect, it } from 'vitest';
import type { DocBlock, DocTocEntry, DocumentModel } from './documentModel';
import { bookmarkListMetaAt, SNIPPET_LEN } from './bookmarkListMeta';
import { snippetAt } from './snippet';

function para(offset: number, text: string): DocBlock {
  return { type: 'paragraph', offset, text, rubies: [], decorations: [] };
}

function model(blocks: DocBlock[], toc: DocTocEntry[] = []): DocumentModel {
  const last = blocks[blocks.length - 1];
  return {
    blocks,
    totalLength: last ? last.offset + last.text.length : 0,
    toc,
    images: new Map()
  };
}

const LONG = 'あ'.repeat(30) + 'い'.repeat(30) + 'う'.repeat(30);

describe('bookmarkListMetaAt', () => {
  it('範囲内は snippetAt と章名がそのまま入る', () => {
    const toc: DocTocEntry[] = [{ level: 1, title: '第一章', offset: 0, blockIndex: 0 }];
    const m = model([para(0, LONG)], toc);
    expect(bookmarkListMetaAt(m, 10)).toEqual({
      excerpt: snippetAt(m, 10, SNIPPET_LEN),
      chapterTitle: '第一章'
    });
  });

  it('範囲外（末尾以降）は末尾 40 文字を抜粋にする', () => {
    const m = model([para(0, LONG)]);
    const tail = LONG.slice(-SNIPPET_LEN);
    expect(bookmarkListMetaAt(m, 90).excerpt).toBe(tail);
    expect(bookmarkListMetaAt(m, 9999).excerpt).toBe(tail);
  });

  it('本文が 40 文字未満で範囲外なら本文全体', () => {
    expect(bookmarkListMetaAt(model([para(0, '短い本文')]), 500).excerpt).toBe('短い本文');
  });

  it('目次なしなら chapterTitle は null', () => {
    expect(bookmarkListMetaAt(model([para(0, LONG)]), 0).chapterTitle).toBeNull();
  });

  it('本文が空なら excerpt は空文字', () => {
    expect(bookmarkListMetaAt(model([]), 5)).toEqual({ excerpt: '', chapterTitle: null });
  });
});
