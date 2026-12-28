// ViewerSlide / ViewerVerticalScrollSlots 共用の画像スタイル解決（react-refresh 対応でコンポーネントと分離）
import type { ViewerZoomMode } from '../../types/viewer';

/**
 * 画像に当てる寸法を返す。
 *
 * fit / fit-width も **寸法を明示する**。`w-full` / `h-full` に任せられないため:
 *   - ViewerSlide のルート div は flex アイテムで幅が shrink-to-fit。`width:100%` は
 *     画像の自然幅に解決してしまい、コンテナより小さい画像を引き伸ばせない
 *     （画像 > コンテナのときだけ flex-shrink が効いて結果的に動いていた）
 *   - object-contain の箱をコンテナ大にすると `getBoundingClientRect().width` が
 *     レターボックス込みの箱幅になり、補間の実測倍率（computePhysicalScale）が壊れる
 *
 * 原寸が未取得のフレームは `{}` を返し、クラス側の `max-*` による収まりに委ねる。
 */
export function getImgStyle(
  page: number,
  naturalSizes: Map<number, { width: number; height: number }>,
  scale: number
): React.CSSProperties {
  const natural = naturalSizes.get(page);
  if (!natural) return {};
  return {
    width: Math.round(natural.width * scale),
    height: Math.round(natural.height * scale)
  };
}

export function getImgClass(zoomMode: ViewerZoomMode): string {
  // fit 系は寸法を style で明示するため、クラスは原寸未取得フレームの保険だけを担う。
  // 見開きを max-w-[50%] で割らないのは、左右のサイズが違うと倍率がズレるため
  // （合計幅から出した単一の倍率を両ページに当てる）＝ 単ページと同じクラスでよい。
  if (zoomMode === 'fit') return 'max-h-full max-w-full object-contain';
  // fit-width は縦に溢れてスクロールするのが正しいので、高さは制限しない
  // （max-h-full を残すと style の height が clamp されて幅も縮む）。
  if (zoomMode === 'fit-width') return 'max-w-full object-contain';
  return 'max-w-none max-h-none';
}
