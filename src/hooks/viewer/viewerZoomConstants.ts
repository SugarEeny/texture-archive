export const FIT_TOLERANCE = 0.005;
/**
 * 拡大/縮小ボタン1回あたりの倍率。加算でなく**乗算**なのは、加算だと変化幅が
 * 倍率に対して相対的でなくなるため（fitScale=3 では1回3%しか動かず、
 * fitScale=0.1 の巨大画像では1回で2倍になる）。
 */
export const ZOOM_STEP_RATIO = 1.25;
export const MIN_SCALE = 0.1;
export const MAX_SCALE = 8;
/**
 * fitScale が MAX_SCALE を超える（＝コンテナの 1/8 より小さい）画像でも
 * 「全体表示のさらに何倍まで」拡大できるかの係数。
 * 絶対値の上限だけだと fitScale が上限を上回り、拡大も縮小もできなくなる。
 */
export const FIT_MAX_FACTOR = 4;
export const DEFAULT_IMAGE_GAP = 0;
export const OVERLAY_DURATION_MS = 800;
export const SCROLL_NAV_COOLDOWN_MS = 500;
export const DIRECTION_OVERLAY_DISPLAY_MS = 1500;
export const DIRECTION_OVERLAY_FADE_MS = 500;
