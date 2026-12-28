/** 時刻(秒)とフレーム番号の相互変換。fps が無効(null/0)なら 0 を返す純粋関数群。 */

/** 秒 → フレーム番号（0 始まり, 切り捨て: フレームの先頭で区切る） */
export function timeToFrame(seconds: number, fps: number | null): number {
  if (!fps || fps <= 0) return 0;
  return Math.floor(seconds * fps);
}

/** フレーム番号 → 秒。フレーム中央に寄せて境界の丸め誤差で隣に飛ぶのを防ぐ */
export function frameToTime(frame: number, fps: number | null): number {
  if (!fps || fps <= 0) return 0;
  return (frame + 0.5) / fps;
}

/** 1 フレーム分の秒数 */
export function frameStepSeconds(fps: number | null): number {
  if (!fps || fps <= 0) return 0;
  return 1 / fps;
}
