let cached: boolean | null = null;

/**
 * iOS / iPadOS の WebKit か。iPadOS の Safari は既定で Mac を名乗るので、タッチの有無で見分ける。
 * 以前は「volume を書いても 1 のまま」で代用していたが、Safari 27 は 0.5 を読み戻すので使えない
 * （2026-12-05 に iOS シミュレーターで確認。docs/lessons.md）。
 */
export function isIosWebKit(): boolean {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
}

/**
 * この端末で media 要素の音量スライダーを出すか。
 * iOS は出さずミュートだけ（ユーザー判断）。それ以外は volume を書いて読み戻せるかで見る。
 * 結果は初回だけ計算して覚える。
 */
export function canSetMediaVolume(): boolean {
  if (cached !== null) return cached;
  if (isIosWebKit()) {
    cached = false;
    return cached;
  }
  const el = document.createElement('audio');
  el.volume = 0.5;
  cached = el.volume === 0.5;
  return cached;
}

/**
 * 動画の層を映像なしの音だけで鳴らすべき環境か。
 * iOS / iPadOS の WebKit は音の出る <video> の同時再生を許さない（ConcurrentPlaybackNotPermitted）。
 */
export function prefersAudioOnlyVideoLayers(): boolean {
  return isIosWebKit();
}

/** テスト専用: キャッシュを捨てる */
export function resetMediaVolumeSupportForTest(): void {
  cached = null;
}
