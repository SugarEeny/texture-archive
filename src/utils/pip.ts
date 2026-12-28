/**
 * ネイティブ Picture-in-Picture が使えるか判定する。
 * 標準 API (document.pictureInPictureEnabled) に加え、iOS Safari 独自の
 * webkitSetPresentationMode（video 要素専用の非標準 API）も機能検出する。
 * iOS の PWA（ホーム画面に追加した standalone 表示モード）は API が存在していても
 * PiP 非対応のため、navigator.standalone（iOS 独自プロパティ）が true の場合は
 * 常に false を返す（実機検証で確認。docs/lessons.md 参照）。
 */
export function canUsePiP(): boolean {
  const isIosStandalonePwa = (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (isIosStandalonePwa) return false;
  const standard = document.pictureInPictureEnabled === true;
  const webkit =
    typeof (HTMLVideoElement.prototype as unknown as { webkitSetPresentationMode?: unknown })
      .webkitSetPresentationMode === 'function';
  return standard || webkit;
}
