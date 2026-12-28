import { describe, it, expect } from 'vitest';
import type { DocTocEntry } from './documentModel';
import { activeTocEntry } from './tocLookup';

const toc: DocTocEntry[] = [
  { level: 1, title: '第一章', offset: 0, blockIndex: 0 },
  { level: 2, title: '一の一', offset: 100, blockIndex: 5 },
  { level: 1, title: '第二章', offset: 500, blockIndex: 20 }
];

describe('activeTocEntry', () => {
  it('TOC が空なら null', () => {
    expect(activeTocEntry([], 0)).toBeNull();
    expect(activeTocEntry([], 999)).toBeNull();
  });

  it('先頭の見出しより前の位置なら null', () => {
    const late: DocTocEntry[] = [{ level: 1, title: '序', offset: 50, blockIndex: 2 }];
    expect(activeTocEntry(late, 49)).toBeNull();
  });

  it('offset 以下で最大の見出しを返す', () => {
    expect(activeTocEntry(toc, 99)?.title).toBe('第一章');
    expect(activeTocEntry(toc, 250)?.title).toBe('一の一');
    expect(activeTocEntry(toc, 10_000)?.title).toBe('第二章');
  });

  it('見出しの開始位置ちょうどはその見出しを返す（境界は含む）', () => {
    expect(activeTocEntry(toc, 0)?.title).toBe('第一章');
    expect(activeTocEntry(toc, 100)?.title).toBe('一の一');
    expect(activeTocEntry(toc, 500)?.title).toBe('第二章');
  });

  it('level を問わず直近の見出しを返す（小見出しに入ればそれが現在位置）', () => {
    const entry = activeTocEntry(toc, 100);
    expect(entry?.level).toBe(2);
    expect(entry?.offset).toBe(100);
  });
});
