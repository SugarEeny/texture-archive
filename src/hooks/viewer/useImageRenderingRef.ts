/**
 * 責務: ビューアー本体の <img> に `image-rendering` を当てる callback ref を返す。
 *        実際に描画されている幅と配信画素幅を実測し、物理的に拡大されている時だけ補間を切る。
 * 利用元: useImageInterpolation（→ useViewerOrchestrator → ViewerSlide / ViewerVerticalScrollSlots）
 * 依存: imageInterpolation（computePhysicalScale / resolveImageRendering）/ ResizeObserver /
 *       img の load イベント / window.devicePixelRatio
 * 注意:
 *   - **倍率は state に載せない**。ズーム・リサイズのたびに変わるため、state 化すると
 *     全ページが再レンダリングされる。callback ref で受けた要素へ直接書く
 *     （`.claude/rules/react-performance.md` / 前例 `document/useDocumentSwipe.ts` の attachTrackInner）。
 *   - **`getImgStyle` の戻り値に `imageRendering` を入れてはいけない**。React は style prop に
 *     無いプロパティを触らないので、ここで書いた値は再レンダリングされても残る。
 *     style prop 側に入れると毎レンダーで上書き（clobber）され、この実装が無効になる。
 *   - 同じ callback を複数の <img> に渡す（見開き2枚・縦読みの可視ページぶん）。
 *     呼び出しごとに独立した購読と cleanup を持つこと。
 *   - `dpr` を引数で受けないのは、DPR の変化が必ず box の変化を伴い ResizeObserver が発火するため
 *     （orchestrator から prop で流す必要が無い）。
 *   - 画像を差し替えても box は変わらず ResizeObserver は発火しない。`naturalWidth` は
 *     デコード完了まで前の値のままなので `load` の購読が必須。
 */
import { useCallback } from 'react';
import { computePhysicalScale, resolveImageRendering } from './imageInterpolation';
import type { ImageInterpolation } from '../../types/viewer';

export function useImageRenderingRef(
  mode: ImageInterpolation
): (el: HTMLImageElement | null) => (() => void) | undefined {
  return useCallback(
    (el: HTMLImageElement | null) => {
      if (!el) return;

      const apply = () => {
        const scale = computePhysicalScale(
          el.getBoundingClientRect().width,
          el.naturalWidth,
          window.devicePixelRatio || 1
        );
        el.style.imageRendering = resolveImageRendering(mode, scale);
      };

      // 既にデコード済み・レイアウト済みの場合はここで確定する
      apply();
      el.addEventListener('load', apply);
      const observer = new ResizeObserver(apply);
      observer.observe(el);

      return () => {
        el.removeEventListener('load', apply);
        observer.disconnect();
        // 付け替え時に前のモードの値を残さない（React は style prop 経由でないため掃除してくれない）
        el.style.imageRendering = '';
      };
    },
    [mode]
  );
}
