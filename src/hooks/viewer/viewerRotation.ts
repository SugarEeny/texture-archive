/**
 * ビューアー回転モード（iOS CSS 擬似フルスクリーン）での画面座標 → 要素ローカル座標変換。
 *
 * 責務: `transform: translateX(100vw) rotate(90deg)` CW 回転時の逆座標変換を提供する純粋関数群。
 *       rotation=0 は恒等変換（既存挙動を一切変えない）。
 * 利用元: useViewerSlideGestures / useVideoGestures
 * 依存: なし（純粋関数のみ）
 * 注意: rotation=90 の変換は必ず surfaceStyle の transform と整合させること。
 *       transform 変更時はこのファイルの逆変換も合わせて更新する。
 */

export type ViewerRotation = 0 | 90;

export interface LocalPoint {
  /** 要素ローカル x 座標 */
  x: number;
  /** 要素ローカル y 座標 */
  y: number;
  /** 要素の論理幅（CSS transform 前のサイズ） */
  width: number;
  /** 要素の論理高さ（CSS transform 前のサイズ） */
  height: number;
}

/**
 * 画面座標 (clientX, clientY) を要素ローカル座標に変換する。
 *
 * rotation=90 は `transformOrigin: 'top left', transform: 'translateX(100vw) rotate(90deg)'`
 * 適用時の逆変換。変換行列 `translate(W, 0) * rotate(90°)` の inverse:
 *   screen = (W - ey, ex)  →  ex = sy, ey = W - sx
 *
 * @param rect el.getBoundingClientRect() の結果（回転後のビジュアル bounding box）
 */
export function toLocalPoint(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  rotation: ViewerRotation
): LocalPoint {
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;

  if (rotation === 0) {
    return { x: sx, y: sy, width: rect.width, height: rect.height };
  }

  // rotation=90: 回転後ビジュアル bbox は {width:W, height:H}。
  //   要素論理幅 = H = rect.height (ex が 0..H の範囲)
  //   要素論理高 = W = rect.width  (ey が 0..W の範囲)
  const logW = rect.height;
  const logH = rect.width;
  return { x: sy, y: logH - sx, width: logW, height: logH };
}

/**
 * 画面空間のデルタ (dsx, dsy) を要素ローカル空間のデルタ (dx, dy) に変換する。
 *
 * rotation=90:
 *   d(ex) = d(sy) = dsy → dx = dsy
 *   d(ey) = d(W - sx) = -dsx → dy = -dsx
 */
export function toLocalDelta(
  dsx: number,
  dsy: number,
  rotation: ViewerRotation
): { dx: number; dy: number } {
  if (rotation === 0) return { dx: dsx, dy: dsy };
  // `|| 0` で -0 を 0 に正規化（-dsx が -0 になる場合の対策）
  return { dx: dsy || 0, dy: -dsx || 0 };
}
