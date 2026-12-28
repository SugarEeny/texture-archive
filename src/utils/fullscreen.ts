/**
 * ネイティブ Fullscreen API が使えるか判定する。
 * iOS Safari は非 video 要素の requestFullscreen() を実装していないため、
 * UA スニッフィングではなく機能検出でボタン表示可否を決める。
 */
export function canUseNativeFullscreen(): boolean {
  return typeof document.documentElement?.requestFullscreen === 'function';
}
