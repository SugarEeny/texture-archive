import type { DocBlock } from './documentModel';

/** 正準形テキスト（blocks[].text の '\n' 連結）を構築する。検索・文脈表示用 */
export function buildFullText(blocks: DocBlock[]): string {
  return blocks.map(b => b.text).join('\n');
}

/**
 * オフセット不変条件の検証。パーサテストが正準形の維持を凍結するために使う。
 * 条件: 先頭 offset は 0、以降 blocks[i+1].offset === blocks[i].offset + text.length + 1
 */
export function hasValidOffsets(blocks: DocBlock[]): boolean {
  let expected = 0;
  for (const block of blocks) {
    if (block.offset !== expected) return false;
    expected = block.offset + block.text.length + 1;
  }
  return true;
}

/**
 * グローバルオフセットを含むブロックの index を二分探索で返す。
 * ブロック末尾直後の区切り文字（\n）位置は直前ブロック扱い。範囲外は端にクランプ、空配列は -1。
 */
export function findBlockIndexByOffset(blocks: DocBlock[], offset: number): number {
  if (blocks.length === 0) return -1;
  if (offset <= 0) return 0;
  let lo = 0;
  let hi = blocks.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (blocks[mid].offset <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
