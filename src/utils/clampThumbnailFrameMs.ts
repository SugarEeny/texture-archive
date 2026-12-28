/**
 * 動画サムネイルの最初の位置（ms）。短尺クリップで抽出に失敗しないよう、長さの半分より先へは行かせない。
 * 長さが不明（null / undefined / NaN / 0 以下）なら offsetMs のまま。負にはしない。
 */
export function clampThumbnailFrameMs(
  offsetMs: number,
  lengthMs: number | null | undefined
): number {
  const known = lengthMs != null && Number.isFinite(lengthMs) && lengthMs > 0;
  return Math.max(0, known ? Math.min(offsetMs, Math.floor(lengthMs / 2)) : offsetMs);
}
