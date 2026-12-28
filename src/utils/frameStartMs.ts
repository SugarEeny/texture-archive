/**
 * 表示中フレームの先頭時刻（ms）。
 * ブラウザは「時刻 t 以前の最後のフレーム」を表示し、サーバーの ffmpeg 切り出しは「ms 以降の最初のフレーム」を取る。
 * t のまま送ると最大 1 フレームずれるので、送る ms を表示中フレームの先頭にそろえる。
 * 浮動小数誤差（0.3 * 30 = 8.999…）でフレーム境界が 1 つ前に落ちないよう epsilon を足す。fps 不明なら t をそのまま丸める。
 */
export function frameStartMs(sec: number, fps: number | null | undefined): number {
  const t = Math.max(0, sec);
  if (!fps || !Number.isFinite(fps) || fps <= 0) return Math.round(t * 1000);
  return Math.floor((Math.floor(t * fps + 1e-6) / fps) * 1000 + 1e-6);
}
