/**
 * 連続再生の帯（BookmarkListPlaybackBand）の高さ。帯は h-11（SP）/ h-12（PC）で描く。
 * 帯の下に本文を置く画面（音声ビューアー）が、帯に重ならないよう下げる量をここから取る。
 */
const BAND_HEIGHT_PX = { mobile: 44, desktop: 48 } as const;
/** 帯と本文の隙間 */
const BAND_GAP_PX = 8;

/** 帯の下に空ける高さ（px）。帯の高さ + 隙間 */
export function bandReservedHeight(mobile: boolean): number {
  return (mobile ? BAND_HEIGHT_PX.mobile : BAND_HEIGHT_PX.desktop) + BAND_GAP_PX;
}
