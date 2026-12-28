/**
 * 連続縦スクロールモードのレイアウト計算ユーティリティ。
 * ページ高さ・累積オフセット・スクロール位置→ページ番号の変換を提供する。
 *
 * 利用元: ViewerVerticalScroll
 * 依存: なし（純粋関数）
 *
 * 注意:
 *   - page は 1-based。offsets 配列は 0-based インデックス（offsets[i] = ページ i+1 の top）
 *   - fit モードは modeScale を使わず、そのページ自身の収まり倍率から高さを出す。
 *     `fitUpscale` を渡さない限り**原寸高を上限にする**（描画側の `max-*` が
 *     縮小方向にしか効かないため、上限を外すとモデルと実描画がズレる）
 */
import type { ViewerZoomMode } from '../../types/viewer';

export function computePageHeight(
  page: number,
  zoomMode: ViewerZoomMode,
  containerW: number,
  containerH: number,
  naturalSizes: Map<number, { width: number; height: number }>,
  modeScale: number,
  fitUpscale = false
): number {
  const size = naturalSizes.get(page);
  if (zoomMode === 'fit') {
    if (!size || size.width === 0 || size.height === 0) return containerH;
    // object-contain の実描画高さ。引き伸ばさない場合は原寸高で頭打ちにする
    const raw = Math.min(containerH / size.height, containerW / size.width);
    return size.height * (fitUpscale ? raw : Math.min(1, raw));
  }
  if (!size || size.width === 0) return containerH;
  if (zoomMode === 'fit-width') return containerW * (size.height / size.width) * modeScale;
  // dot / custom
  return size.height * modeScale;
}

export function buildCumulativeOffsets(heights: number[], imageGap: number): number[] {
  const offsets: number[] = [];
  let acc = 0;
  for (let i = 0; i < heights.length; i++) {
    offsets.push(acc);
    acc += heights[i] + (i < heights.length - 1 ? imageGap : 0);
  }
  return offsets;
}

/**
 * スクロール位置から 1 始まりの小数ページ位置を返す。
 * 例: page1 の中間 (scrollTop=300, offsets=[0,600,...]) → 1.5
 */
export function computeScrollFraction(
  scrollTop: number,
  offsets: number[],
  totalPages: number
): number {
  if (totalPages <= 0 || offsets.length === 0) return 1;
  const i = pageAtScrollTop(scrollTop, offsets);
  const top = offsets[i];
  const next = i + 1 < offsets.length ? offsets[i + 1] : top + 1;
  const frac = next > top ? (scrollTop - top) / (next - top) : 0;
  return Math.min(totalPages, i + 1 + frac); // 1-based
}

/**
 * 縦スクロールに渡す modeScale を解決する。
 * fit/fit-width は ViewerVerticalScroll が自前コンテナから高さを再計算するため 1 を返す。
 * dot のみ DPR 補正済みスケール（1/dpr、物理ピクセル等倍）をそのまま使う。
 * （custom は縦スクロールでは描画されないため考慮不要）
 */
export function resolveVerticalModeScale(mode: ViewerZoomMode, modeScale: number): number {
  return mode === 'dot' ? modeScale : 1;
}

/**
 * スクロールコンテナ末尾に必要な余白を返す。
 * 各ページがビューポート最上部まで到達できるよう、最終ページ高がビューポートより
 * 低い分を補う。ブラウザの scrollTop クランプで末尾ページへ snap できない問題を防ぐ。
 */
export function computeTrailingSpacer(heights: number[], containerH: number): number {
  if (heights.length === 0) return 0;
  const last = heights[heights.length - 1];
  return Math.max(0, containerH - last);
}

/**
 * 縦スクロール時の指定ページの実効スケール（CSS px ベース）を返す。
 * computePageHeight と同じ計算から導出し、描画倍率と表示%を一致させる。
 * 表示%は呼び出し側で `* dpr * 100` する。
 * modeScale は resolveVerticalModeScale 後の値（dot は 1/dpr、それ以外 1）を渡す。
 */
export function computeVerticalEffectiveScale(
  page: number,
  zoomMode: ViewerZoomMode,
  containerW: number,
  containerH: number,
  naturalSizes: Map<number, { width: number; height: number }>,
  modeScale: number,
  fitUpscale = false
): number {
  const size = naturalSizes.get(page);
  if (!size || size.height === 0) return 1;
  // 初期 0-size フレームは 1（=100%）に退避。dot はコンテナ非依存のため常に厳密計算。
  if (zoomMode !== 'dot' && (containerW === 0 || containerH === 0)) return 1;
  return (
    computePageHeight(page, zoomMode, containerW, containerH, naturalSizes, modeScale, fitUpscale) /
    size.height
  );
}

/**
 * ライブの scrollTop から現在ページを算出し delta を加えた目標ページを返す。
 * state.pageNumber ではなく実スクロール位置基準にすることで、smooth スクロール中の
 * 連続入力でも正確に累積できる。
 */
export function resolveRelativeTarget(
  scrollTop: number,
  offsets: number[],
  delta: number,
  totalPages: number
): number {
  const cur = pageAtScrollTop(scrollTop, offsets) + 1; // 1-based
  return Math.max(1, Math.min(totalPages, cur + delta));
}

/**
 * 二分探索で scrollTop がどのページ（0-based index）に対応するか返す。
 *
 * offsets に小数点以下の値が入る場合（横長画像の fit モードなど）、ブラウザは
 * scrollTo(offsets[i]) を整数に切り捨てた scrollTop を返すため、厳密比較では
 * offsets[i] > scrollTop となりページを1つ手前に誤検出してしまう。
 * Math.floor(offsets[mid]) と比較することで、小数の切り捨て誤差を吸収する。
 */
export function pageAtScrollTop(scrollTop: number, offsets: number[]): number {
  if (offsets.length === 0) return 0;
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (Math.floor(offsets[mid]) <= scrollTop) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
