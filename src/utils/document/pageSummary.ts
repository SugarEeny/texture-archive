import type { DocChunk } from './chunking';

/** 実測が1つも無い段階の仮の文字密度（1ページあたり文字数） */
const DEFAULT_CHARS_PER_PAGE = 600;

export interface PageSummary {
  totalPages: number;
  /** 全チャンク実測済みなら true（UI は false のとき「約」表示にする） */
  isExact: boolean;
  /** 指定チャンクより前の累積ページ数（グローバルページ番号の基底） */
  pagesBefore: (chunkIndex: number) => number;
}

/**
 * チャンクごとの実測ページ数（counts）と未実測分の推定を合算する。
 * 推定は実測済みチャンクの文字密度（文字数/ページ）を全体に外挿する。
 */
export function summarizePageCounts(
  chunks: DocChunk[],
  counts: ReadonlyMap<number, number>
): PageSummary {
  let measuredChars = 0;
  let measuredPages = 0;
  for (const [index, pages] of counts) {
    const c = chunks[index];
    if (!c) continue;
    measuredChars += c.endOffset - c.startOffset;
    measuredPages += pages;
  }
  const charsPerPage = measuredPages > 0 ? measuredChars / measuredPages : DEFAULT_CHARS_PER_PAGE;

  const pagesOf = (index: number): number =>
    counts.get(index) ??
    Math.max(1, Math.round((chunks[index].endOffset - chunks[index].startOffset) / charsPerPage));

  const cumulative: number[] = [0];
  for (let i = 0; i < chunks.length; i++) cumulative.push(cumulative[i] + pagesOf(i));

  return {
    totalPages: cumulative[chunks.length] ?? 0,
    isExact: chunks.every((_, i) => counts.has(i)),
    pagesBefore: chunkIndex => cumulative[Math.max(0, Math.min(chunkIndex, chunks.length))] ?? 0
  };
}
