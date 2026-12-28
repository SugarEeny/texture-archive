/**
 * ffprobe の `r_frame_rate` / `avg_frame_rate` 文字列（"num/den" もしくは数値文字列）を
 * fps（小数3桁丸め）へ変換する純粋関数。取得不能・0・不正値は null。
 *
 * 例: "30/1" -> 30, "30000/1001" -> 29.97, "0/0" -> null
 */
export function parseFrameRate(raw: string | null | undefined): number | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  let fps: number;
  if (trimmed.includes('/')) {
    const [num, den] = trimmed.split('/').map(Number);
    if (!Number.isFinite(num) || !Number.isFinite(den) || num === 0 || den === 0) return null;
    fps = num / den;
  } else {
    fps = Number(trimmed);
  }
  if (!Number.isFinite(fps) || fps <= 0) return null;
  return Math.round(fps * 1000) / 1000;
}
