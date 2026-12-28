/**
 * 区間ループの 2 つの時間軸（MSE の伸び続ける media 時刻 / 原本の時刻）の換算。
 * 周回 k の開始は k * periodSec の掛け算で出す（足し込むと浮動小数のずれが積もる）。
 */

export type LoopSegment = {
  /** 原本での区間の開始 A（秒） */
  startSec: number;
  /** 原本での区間の終了 B（秒、含まない） */
  endSec: number;
  /** 断片 MP4 の映像の尺（秒）。ほぼ B-A */
  periodSec: number;
};

/** 周期が区間長より長いとき、原本の時刻を B 未満に収めるための余白（1µs） */
const BELOW_END_EPSILON = 1e-6;

/** media 時刻が何周目か（0 始まり）。k*period ちょうどは k 周目 */
export function iterationAt(mediaSec: number, seg: LoopSegment): number {
  const p = seg.periodSec;
  if (!(p > 0) || !(mediaSec > 0)) return 0;
  let k = Math.floor(mediaSec / p);
  // 除算の丸めで境目が ±1 周ずれるのを、掛け算で作った開始時刻との比較で直す
  if ((k + 1) * p <= mediaSec) k += 1;
  else if (k * p > mediaSec) k -= 1;
  return Math.max(0, k);
}

/** media 時刻 → 原本の時刻。余りが区間長以上なら B 未満へ収める */
export function mediaToSource(mediaSec: number, seg: LoopSegment): number {
  const k = iterationAt(mediaSec, seg);
  const rem = Math.max(0, mediaSec - k * seg.periodSec);
  const len = seg.endSec - seg.startSec;
  if (rem >= len) return seg.endSec - Math.min(BELOW_END_EPSILON, len);
  return seg.startSec + rem;
}

/** 原本の時刻 → mediaNow が属する周回の中の media 時刻。[A, B) の外は null */
export function sourceToMedia(srcSec: number, mediaNow: number, seg: LoopSegment): number | null {
  if (!(srcSec >= seg.startSec && srcSec < seg.endSec)) return null;
  const k = iterationAt(mediaNow, seg);
  return k * seg.periodSec + (srcSec - seg.startSec);
}
