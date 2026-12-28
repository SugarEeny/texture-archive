import { describe, it, expect } from 'vitest';
import { activeTocPage } from './comicInfoToc';
import type { ComicInfoTocEntry } from '../types/comicInfo';

const toc: ComicInfoTocEntry[] = [
  { page: 1, title: '第1話' },
  { page: 20, title: '第2話' },
  { page: 45, title: '第3話' }
];

describe('activeTocPage', () => {
  it('現在ページ以下で最も近い章を返す', () => {
    expect(activeTocPage(toc, 30)).toBe(20);
    expect(activeTocPage(toc, 20)).toBe(20);
    expect(activeTocPage(toc, 45)).toBe(45);
  });

  it('どの章より前なら null を返す', () => {
    expect(activeTocPage([{ page: 5, title: '第1話' }], 3)).toBeNull();
  });

  // ComicInfo の Page 要素順は保証されないため並び順に依存しない
  it('順不同の目次でも正しく判定する', () => {
    const shuffled: ComicInfoTocEntry[] = [
      { page: 45, title: '第3話' },
      { page: 1, title: '第1話' },
      { page: 20, title: '第2話' }
    ];
    expect(activeTocPage(shuffled, 30)).toBe(20);
  });

  it('目次が空なら null を返す', () => {
    expect(activeTocPage([], 10)).toBeNull();
  });
});
