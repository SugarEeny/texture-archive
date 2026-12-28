import type { DocBlock } from './documentModel';

/** 遅延レイアウトの単位。1チャンク = 1 multicol コンテナとして描画される */
export interface DocChunk {
  /** model.blocks 上の開始 index（含む） */
  blockStart: number;
  /** model.blocks 上の終了 index（含まない） */
  blockEnd: number;
  startOffset: number;
  /** 次チャンクの startOffset と一致（最終チャンクは正準形全長 + 1） */
  endOffset: number;
}

export const DEFAULT_CHUNK_CHARS = 20000;

/**
 * ブロック境界でチャンク分割する。目標文字数の半分を超えていれば
 * 見出しの直前・改ページの直前を優先境界として採用する（章頭がチャンク頭に揃い、
 * レイアウトキャッシュの再利用性とページ境界の安定性が上がるため）。
 *
 * 改ページを「直後」ではなく「直前」で切るのは、改ページブロックがチャンク末尾に来ると
 * その強制改ページ（break-before: column）がフロー末尾に空カラムを1枚生み、
 * 白紙ページとして数えられてしまうため（1チャンク = 1 multicol コンテナ）。
 * 次チャンク先頭に置けばフラグメンテナ先頭の強制改ページとして無視され、
 * チャンク境界自体が改ページになるので見た目は変わらない。
 */
export function splitChunks(blocks: DocBlock[], targetChars = DEFAULT_CHUNK_CHARS): DocChunk[] {
  const chunks: DocChunk[] = [];
  let start = 0;
  let accumulated = 0;

  const close = (endExclusive: number) => {
    const next = blocks[endExclusive];
    const last = blocks[endExclusive - 1];
    chunks.push({
      blockStart: start,
      blockEnd: endExclusive,
      startOffset: blocks[start].offset,
      endOffset: next ? next.offset : last.offset + last.text.length + 1
    });
    start = endExclusive;
    accumulated = 0;
  };

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    accumulated += block.text.length + 1;
    const next = blocks[i + 1];
    if (!next) break;
    const overHalf = accumulated >= targetChars / 2;
    // 改ページの判定を見出しより先に置く: 「改ページ → 見出し」が並ぶとき見出し規則で切ると
    // 改ページがチャンク末尾に残り空カラムを生む。
    // i > start は改ページがチャンク先頭に来たときに空チャンクを作らないためのガード
    if (block.type === 'pageBreak' && overHalf && i > start) close(i);
    else if (next.type === 'heading' && overHalf) close(i + 1);
    else if (accumulated >= targetChars) close(i + 1);
  }
  if (start < blocks.length) close(blocks.length);
  return chunks;
}
