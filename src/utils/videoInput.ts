/** 動画ビューアーのキーボード/タップ入力を解決する純粋関数。 */

export type VideoKeyAction =
  | 'toggle-play'
  | 'seek-back'
  | 'seek-fwd'
  | 'seek-back-long'
  | 'seek-fwd-long'
  | 'volume-up'
  | 'volume-down'
  | 'frame-back'
  | 'frame-fwd'
  | 'toggle-fullscreen'
  | 'toggle-mute'
  | 'rate-down'
  | 'rate-up'
  | 'close';

/** キー名 → 操作。該当なしは null。入力欄での入力中は呼び出し側で無効化する。 */
export function resolveVideoKeyAction(key: string): VideoKeyAction | null {
  switch (key) {
    case ' ':
    case 'k':
      return 'toggle-play';
    case 'ArrowLeft':
      return 'seek-back';
    case 'ArrowRight':
      return 'seek-fwd';
    case 'j':
      return 'seek-back-long';
    case 'l':
      return 'seek-fwd-long';
    case 'ArrowUp':
      return 'volume-up';
    case 'ArrowDown':
      return 'volume-down';
    case ',':
      return 'frame-back';
    case '.':
      return 'frame-fwd';
    case '<':
      return 'rate-down';
    case '>':
      return 'rate-up';
    case 'f':
      return 'toggle-fullscreen';
    case 'm':
      return 'toggle-mute';
    case 'Escape':
      return 'close';
    default:
      return null;
  }
}

const VOLUME_STEP = 0.05;

/** 現在音量 + 方向 → 次の音量（0〜1 クランプ・小数2桁丸め）。 */
export function nextVolume(current: number, dir: 1 | -1, step = VOLUME_STEP): number {
  const v = current + dir * step;
  return Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
}

/** ダブルタップの x 位置 → シーク方向（左1/3=-1, 右1/3=+1, 中央=0）。 */
export function resolveTapSeek(x: number, width: number): -1 | 0 | 1 {
  if (width <= 0) return 0;
  if (x < width / 3) return -1;
  if (x > (width * 2) / 3) return 1;
  return 0;
}
