import {
  VERIFY_DISTANCE,
  VERIFY_MIN_POINTS,
  VERIFY_MIN_RATIO,
  VIDEO_DURATION_TOLERANCE
} from '../duplicates/duplicateConstants';
import { hammingDistanceHex } from '../perceptualHash';

export interface VideoPoint {
  posMs: number;
  hash: string;
}

/** 旧の代表点の位置を、新しい尺に比例させた位置（尺の内側に収める） */
export function scaledPosition(posMs: number, oldLen: number, newLen: number): number {
  return Math.max(0, Math.min(Math.round((posMs * newLen) / oldLen), newLen - 1));
}

/**
 * 旧ファイルと新ファイルが同じ動画か。
 * newHashes[i] は oldPoints[i] を新しい尺に比例させた位置で抜いたフレームの dHash64（抜けなければ null）。
 * 尺の差が許容内で、距離 ≤ VERIFY_DISTANCE の点が旧の点数の VERIFY_MIN_RATIO 以上、
 * かつ min(VERIFY_MIN_POINTS, 旧の点数) 点以上なら同じとみなす
 */
export function judgeVideoMatch(
  oldPoints: readonly VideoPoint[],
  newHashes: readonly (string | null)[],
  oldLen: number,
  newLen: number
): boolean {
  if (oldPoints.length === 0 || oldLen <= 0 || newLen <= 0) return false;
  if (Math.abs(oldLen - newLen) / Math.max(oldLen, newLen) > VIDEO_DURATION_TOLERANCE) return false;
  let matched = 0;
  oldPoints.forEach((p, i) => {
    const h = newHashes[i];
    if (h && h.length === p.hash.length && hammingDistanceHex(p.hash, h) <= VERIFY_DISTANCE)
      matched++;
  });
  return (
    matched / oldPoints.length >= VERIFY_MIN_RATIO &&
    matched >= Math.min(VERIFY_MIN_POINTS, oldPoints.length)
  );
}
