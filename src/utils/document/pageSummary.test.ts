import { describe, expect, it } from 'vitest';
import type { DocChunk } from './chunking';
import { summarizePageCounts } from './pageSummary';

function chunk(blockStart: number, startOffset: number, endOffset: number): DocChunk {
  return { blockStart, blockEnd: blockStart + 1, startOffset, endOffset };
}

describe('summarizePageCounts', () => {
  // 3チャンク: 各 1000 文字
  const chunks = [chunk(0, 0, 1000), chunk(1, 1000, 2000), chunk(2, 2000, 3000)];

  it('全チャンク実測済みなら正確な合計を返す', () => {
    const counts = new Map([
      [0, 4],
      [1, 5],
      [2, 3]
    ]);
    const s = summarizePageCounts(chunks, counts);
    expect(s.totalPages).toBe(12);
    expect(s.isExact).toBe(true);
    expect(s.pagesBefore(0)).toBe(0);
    expect(s.pagesBefore(2)).toBe(9);
  });

  it('未実測チャンクは実測済みの文字密度から推定する', () => {
    // chunk0: 1000文字で4ページ → 250文字/ページ → chunk1,2 も各4ページと推定
    const counts = new Map([[0, 4]]);
    const s = summarizePageCounts(chunks, counts);
    expect(s.totalPages).toBe(12);
    expect(s.isExact).toBe(false);
    expect(s.pagesBefore(1)).toBe(4);
    expect(s.pagesBefore(2)).toBe(8);
  });

  it('実測が1つも無ければ既定密度で推定し、最低1ページ', () => {
    const s = summarizePageCounts([chunk(0, 0, 10)], new Map());
    expect(s.totalPages).toBe(1);
    expect(s.isExact).toBe(false);
  });
});
