/** トラックの時間軸ミニバー上の位置（すべて 0〜100 の %）。 */
export interface TrackRangePercents {
  /** 左端の位置 */
  startPct: number;
  /** 幅。点のしおり（終了なし）は 0 */
  widthPct: number;
  /** 再生位置。playheadMs が null なら null */
  playheadPct: number | null;
}

const clampPct = (v: number) => Math.min(100, Math.max(0, v));

/**
 * しおりの範囲と再生位置を、トラック全長に対する % へ変換する。
 * 0〜100 に切り詰め、長さを超える範囲は端で切る。endMs が null（点）なら幅 0。
 * durationMs が null / 0 以下（長さ不明）なら null。
 */
export function trackRangePercents(
  startMs: number,
  endMs: number | null,
  durationMs: number | null,
  playheadMs: number | null
): TrackRangePercents | null {
  if (durationMs == null || durationMs <= 0) return null;
  const toPct = (ms: number) => clampPct((ms / durationMs) * 100);
  const startPct = toPct(startMs);
  const endPct = endMs == null ? startPct : Math.max(startPct, toPct(endMs));
  return {
    startPct,
    widthPct: endPct - startPct,
    playheadPct: playheadMs == null ? null : toPct(playheadMs)
  };
}
