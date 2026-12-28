// 連続スクロールモードで「どのチャンクを DOM に載せるか」を決める純関数。
//
// 全文を一度に描画すると長編（数十万字）で初期レイアウトが重いため、現在位置の
// チャンクだけを載せ、端に近づいたら継ぎ足す（append-only）。外さないのは、外すと
// prepend と同じスクロール位置補正が往復で必要になり誤差が累積するのと、
// 外した範囲のしおりハイライト・選択が壊れるため。

import type { DocChunk } from './chunking';

/** DOM に載っているチャンクの範囲（両端を含む） */
export interface MountRange {
  start: number;
  end: number;
}

export type MountAction = 'append' | 'prepend' | 'none';

/**
 * 現在のスクロール位置から、次に継ぎ足すべきチャンクの向きを決める。
 * 閾値は1画面分。1レイアウトにつき1チャンクだけ動かす契約（呼び出し側で保証する）。
 */
export function nextMountAction(
  mount: MountRange,
  chunkCount: number,
  box: { pos: number; max: number; clientExtent: number }
): MountAction {
  const threshold = box.clientExtent;
  if (box.max - box.pos < threshold && mount.end + 1 < chunkCount) return 'append';
  if (box.pos < threshold && mount.start > 0) return 'prepend';
  return 'none';
}

/** 遠方ジャンプ用。対象チャンクだけを載せ直す（範囲の拡張ではない） */
export function resetMountFor(chunkIndex: number): MountRange {
  return { start: chunkIndex, end: chunkIndex };
}

/** 対象チャンクが載っていなければ載せ直した範囲を返す。載っていれば現在の範囲をそのまま返す */
export function mountRangeFor(mount: MountRange, chunkIndex: number): MountRange {
  if (chunkIndex < mount.start || chunkIndex > mount.end) return resetMountFor(chunkIndex);
  return mount;
}

/** グローバル文字オフセットを含むチャンクの index（範囲外は両端にクランプ） */
export function chunkIndexOf(chunks: DocChunk[], offset: number): number {
  let lo = 0;
  let hi = chunks.length - 1;
  if (hi < 0) return 0;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (chunks[mid].startOffset <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
