// 青空文庫の見出しに描画専用フラグを立てる後処理パス（text / offset は一切変えない）
// 前後のブロックを見る必要があるため、parseAozora の行ループ完了後に一括で実行する

import type { DocBlock } from '../documentModel';

/** 空行（青空の空行は text 空の paragraph になる）。改ページの隣接判定はこれを透過する */
function isBlankParagraph(block: DocBlock): boolean {
  return block.type === 'paragraph' && block.text === '';
}

/**
 * 大見出し（level 1）を「1ページまるごと中央表示」にする。
 *
 * - 大見出しに fullPage + breakBefore を立てる（見出し自身が必ずページ頭に来る）。
 * - 前後に隣接する ［＃改ページ］ の breakBefore を落とす:
 *   前側は見出し自身の改ページと二重になり「改ページブロックだけの白紙ページ」ができる。
 *   後側は見出しがカラムを使い切って既に次ページが始まっているため、追加の強制改ページが
 *   もう1枚白紙を生む。
 * - 改ページブロック自体は削除しない: ブロックを1個消すと後続の offset が全てずれ、
 *   保存済みしおりが壊れる（documentModel.ts の正準形定義を参照）。
 */
export function applyAozoraHeadingPresentation(blocks: DocBlock[]): void {
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.type !== 'heading' || block.level !== 1) continue;
    block.fullPage = true;
    block.breakBefore = true;
    clearAdjacentPageBreak(blocks, i, -1);
    clearAdjacentPageBreak(blocks, i, 1);
  }
}

/**
 * 見出しから step 方向へ空行を透過し、最初の非空ブロックが改ページならその強制改ページを落とす。
 *
 * 空行を透過するのは、実ファイルの ［＃改ページ］ 前後に空行が入る組版が普通にあり、
 * 厳密な隣接判定だと「空行だけのページ」が残って白紙ページを消しきれないため。
 */
function clearAdjacentPageBreak(blocks: DocBlock[], from: number, step: 1 | -1): void {
  for (let i = from + step; i >= 0 && i < blocks.length; i += step) {
    const block = blocks[i];
    if (isBlankParagraph(block)) continue;
    if (block.type === 'pageBreak') delete block.breakBefore;
    return;
  }
}
