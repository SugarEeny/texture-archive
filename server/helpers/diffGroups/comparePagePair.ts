import {
  DIFF_BLOCK_SIZE,
  DIFF_BLOCK_UNTOUCHED_MAX_RATIO,
  DIFF_MAX_CHANGED_RATIO,
  DIFF_MIN_UNTOUCHED_BLOCK_RATIO,
  DIFF_PIXEL_TAU,
  DIFF_WORK_SIZE
} from './diffGroupConstants';

/**
 * 後段の判定: 縮小・グレースケール化した 2 枚のページを画素単位で比較し、
 * 「変化の量」と「変化の空間的な広がり」を数える。
 *
 * 変化率（changedRatio）だけでは、実測（dev.db id 463・464、2026-09-22）で
 * 「同じ場面でカメラ位置が違う」ペア（29.6%）と「表情 + 文字枠の差分」ペア（24.2%）が
 * 接近していて区別できない。無傷ブロック率（untouchedBlockRatio: 前者は 26%、
 * 後者は 63%）がこの 2 つを分ける唯一の軸になる。具体的な数値の根拠は
 * `diffGroupConstants.ts` の DIFF_MAX_CHANGED_RATIO / DIFF_MIN_UNTOUCHED_BLOCK_RATIO
 * の JSDoc を参照。
 *
 * N=1500 の家族で最大 3 万ペア × 36,864 画素（DIFF_WORK_SIZE=192）を処理しうるため、
 * 1 パスで changedRatio と untouchedBlockRatio を同時に数え、内側のループでは
 * 関数呼び出し・オブジェクト生成をしない。
 */
export interface PagePairMetrics {
  changedRatio: number;
  untouchedBlockRatio: number;
}

/**
 * @param a,b 同じ寸法（size × size）のグレースケール raw（1 画素 1 バイト）
 * @throws a と b の長さが一致しない、または size*size でない場合
 */
export function comparePagePair(
  a: Uint8Array,
  b: Uint8Array,
  size: number = DIFF_WORK_SIZE
): PagePairMetrics {
  const total = size * size;
  if (a.length !== total || b.length !== total) {
    throw new Error(
      `comparePagePair: expected ${size}x${size} (${total} bytes), got a=${a.length} b=${b.length}`
    );
  }

  // 端が DIFF_BLOCK_SIZE で割り切れない場合も、欠けた分は小さい 1 ブロックとして数える
  const cols = Math.ceil(size / DIFF_BLOCK_SIZE);
  const rows = Math.ceil(size / DIFF_BLOCK_SIZE);
  const blockCount = cols * rows;
  const blockChanged = new Int32Array(blockCount);
  const blockTotal = new Int32Array(blockCount);

  let changedPixels = 0;

  for (let y = 0; y < size; y++) {
    const rowBase = ((y / DIFF_BLOCK_SIZE) | 0) * cols;
    const rowOffset = y * size;
    for (let x = 0; x < size; x++) {
      const idx = rowBase + ((x / DIFF_BLOCK_SIZE) | 0);
      blockTotal[idx]++;
      const diff = a[rowOffset + x] - b[rowOffset + x];
      if ((diff < 0 ? -diff : diff) > DIFF_PIXEL_TAU) {
        changedPixels++;
        blockChanged[idx]++;
      }
    }
  }

  let untouchedBlocks = 0;
  for (let i = 0; i < blockCount; i++) {
    if (blockChanged[i] / blockTotal[i] < DIFF_BLOCK_UNTOUCHED_MAX_RATIO) untouchedBlocks++;
  }

  return {
    changedRatio: changedPixels / total,
    untouchedBlockRatio: untouchedBlocks / blockCount
  };
}

/** DIFF_MAX_CHANGED_RATIO 以下 かつ DIFF_MIN_UNTOUCHED_BLOCK_RATIO 以上なら「同じ絵の差分」とみなす */
export function isDiffPair(m: PagePairMetrics): boolean {
  return (
    m.changedRatio <= DIFF_MAX_CHANGED_RATIO &&
    m.untouchedBlockRatio >= DIFF_MIN_UNTOUCHED_BLOCK_RATIO
  );
}
