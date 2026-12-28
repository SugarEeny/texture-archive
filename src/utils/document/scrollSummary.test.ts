import { describe, it, expect } from 'vitest';
import type { DocChunk } from './chunking';
import { scrollPageNumbers, summarizeChunkExtents } from './scrollSummary';

const chunk = (startOffset: number, endOffset: number): DocChunk => ({
  blockStart: 0,
  blockEnd: 0,
  startOffset,
  endOffset
});

/** 各 1000 文字のチャンク3つ */
const CHUNKS = [chunk(0, 1000), chunk(1000, 2000), chunk(2000, 3000)];
const VIEWPORT = 500;

describe('summarizeChunkExtents', () => {
  it('全チャンク実測済みなら総和がそのまま総長になり isExact が立つ', () => {
    const extents = new Map([
      [0, 2000],
      [1, 3000],
      [2, 1000]
    ]);
    const s = summarizeChunkExtents(CHUNKS, extents, VIEWPORT);
    expect(s.totalExtent).toBe(6000);
    expect(s.isExact).toBe(true);
  });

  it('未実測チャンクは実測済みの文字密度（px/文字）で外挿する', () => {
    // チャンク0 を 2000px で実測 → 1000文字あたり 2000px = 2px/文字
    // 残り2チャンク（各1000文字）は 2000px ずつと推定 → 合計 6000px
    const s = summarizeChunkExtents(CHUNKS, new Map([[0, 2000]]), VIEWPORT);
    expect(s.totalExtent).toBe(6000);
    expect(s.isExact).toBe(false);
  });

  it('実測が1つも無ければ「1画面 = 600文字」の仮密度で推定する', () => {
    // 500px / 600文字 → 1000文字 ≒ 833px、3チャンクで 2499px
    const s = summarizeChunkExtents(CHUNKS, new Map(), VIEWPORT);
    expect(s.totalExtent).toBe(2499);
    expect(s.isExact).toBe(false);
  });

  it('extentBefore は指定チャンクより前の累積 px を返す', () => {
    const extents = new Map([
      [0, 2000],
      [1, 3000],
      [2, 1000]
    ]);
    const s = summarizeChunkExtents(CHUNKS, extents, VIEWPORT);
    expect(s.extentBefore(0)).toBe(0);
    expect(s.extentBefore(1)).toBe(2000);
    expect(s.extentBefore(2)).toBe(5000);
  });

  it('チャンクが空なら総長 0', () => {
    const s = summarizeChunkExtents([], new Map(), VIEWPORT);
    expect(s.totalExtent).toBe(0);
    expect(s.extentBefore(0)).toBe(0);
  });
});

describe('scrollPageNumbers', () => {
  it('画面1枚を1ページとして数える', () => {
    expect(scrollPageNumbers(0, 3000, 500)).toEqual({ globalPage: 1, totalPages: 6 });
    expect(scrollPageNumbers(500, 3000, 500)).toEqual({ globalPage: 2, totalPages: 6 });
    expect(scrollPageNumbers(1200, 3000, 500)).toEqual({ globalPage: 3, totalPages: 6 });
  });

  it('総ページ数は切り上げ（端数のページも1枚と数える）', () => {
    expect(scrollPageNumbers(0, 2600, 500).totalPages).toBe(6);
  });

  it('現在ページは総ページ数を超えない', () => {
    expect(scrollPageNumbers(999999, 3000, 500).globalPage).toBe(6);
  });

  it('viewport 未確定（0）なら totalPages 0 を返す（UI 側でページ表示を伏せる）', () => {
    expect(scrollPageNumbers(0, 3000, 0)).toEqual({ globalPage: 1, totalPages: 0 });
  });
});
