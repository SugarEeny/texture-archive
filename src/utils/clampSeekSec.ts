const FALLBACK_FPS = 30;

/**
 * シーク先（秒）を 0 〜 (duration − 1 フレーム) に収める。
 * ブラウザの HLS は長さちょうどへシークするとフレームが無く seeking のまま止まるため、最後の 1 フレーム手前を上限にする。
 * duration が有限でなければ上限なし。1 フレーム未満の短さなら 0。
 */
export function clampSeekSec(
  sec: number,
  durationSec: number,
  fps: number | null | undefined
): number {
  const lower = Math.max(0, sec);
  if (!Number.isFinite(durationSec)) return lower;
  const frame = 1 / (fps && Number.isFinite(fps) && fps > 0 ? fps : FALLBACK_FPS);
  return Math.min(Math.max(0, durationSec - frame), lower);
}
