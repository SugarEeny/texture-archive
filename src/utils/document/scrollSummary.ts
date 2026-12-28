// 連続スクロールの総長（px）推定とページ数換算。
//
// pageSummary.ts と同じ「実測 + 文字密度で外挿 + isExact」の考え方だが、単位が
// ページではなく px。チャンク境界はページ境界に揃わないため、チャンクごとに
// ページ数へ丸めると最大 ±0.5 ページ/チャンクの誤差が累積してしまう。

import type { DocChunk } from './chunking';

/** 実測が1つも無い段階の仮の文字密度（1画面あたり文字数） */
const DEFAULT_CHARS_PER_SCREEN = 600;

export interface ScrollSummary {
  /** 未実測チャンクを文字密度で外挿した全長（読み進み方向の px） */
  totalExtent: number;
  /** 指定チャンクより前の累積 px（グローバルな読み進み距離の基底） */
  extentBefore: (chunkIndex: number) => number;
  /** 全チャンク実測済みなら true（UI は false のとき「約」表示にする） */
  isExact: boolean;
}

export function summarizeChunkExtents(
  chunks: DocChunk[],
  extents: ReadonlyMap<number, number>,
  viewportExtent: number
): ScrollSummary {
  let measuredChars = 0;
  let measuredExtent = 0;
  for (const [index, extent] of extents) {
    const c = chunks[index];
    if (!c) continue;
    measuredChars += c.endOffset - c.startOffset;
    measuredExtent += extent;
  }
  const pxPerChar =
    measuredChars > 0 ? measuredExtent / measuredChars : viewportExtent / DEFAULT_CHARS_PER_SCREEN;

  const extentOf = (index: number): number =>
    extents.get(index) ?? Math.round((chunks[index].endOffset - chunks[index].startOffset) * pxPerChar);

  const cumulative: number[] = [0];
  for (let i = 0; i < chunks.length; i++) cumulative.push(cumulative[i] + extentOf(i));

  return {
    totalExtent: cumulative[chunks.length] ?? 0,
    extentBefore: index => cumulative[Math.max(0, Math.min(index, chunks.length))] ?? 0,
    isExact: chunks.length > 0 && chunks.every((_, i) => extents.has(i))
  };
}

/** 連続スクロールを「画面1枚 = 1ページ」に換算する（進捗表示をページ数にしている場合の表示用） */
export function scrollPageNumbers(
  globalReadingPos: number,
  totalExtent: number,
  viewportExtent: number
): { globalPage: number; totalPages: number } {
  if (viewportExtent <= 0) return { globalPage: 1, totalPages: 0 };
  const totalPages = Math.max(1, Math.ceil(totalExtent / viewportExtent));
  const globalPage = Math.min(totalPages, Math.floor(globalReadingPos / viewportExtent) + 1);
  return { globalPage, totalPages };
}
