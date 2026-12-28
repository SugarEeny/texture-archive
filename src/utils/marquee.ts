/**
 * 責務: 長い名前を横に流す（マーキー）時の所要時間を、流す距離から計算する純粋関数
 * 利用元: MarqueeText
 */

/** 本文と写しの間隔（px） */
export const MARQUEE_GAP_PX = 32;

export interface MarqueeTiming {
  /** 先頭での停止を含む 1 周の秒数 */
  durationSec: number;
  /** 1 周のうち停止が占める割合（keyframes の %） */
  pausePercent: number;
}

interface MarqueeOptions {
  speedPxPerSec?: number;
  pauseSec?: number;
}

/** 流す距離（px）が 0 以下・非有限なら null（流す必要が無い） */
export function marqueeTiming(
  distancePx: number,
  { speedPxPerSec = 40, pauseSec = 2 }: MarqueeOptions = {}
): MarqueeTiming | null {
  if (!Number.isFinite(distancePx) || distancePx <= 0 || speedPxPerSec <= 0) return null;
  const durationSec = pauseSec + distancePx / speedPxPerSec;
  return { durationSec, pausePercent: (pauseSec / durationSec) * 100 };
}
