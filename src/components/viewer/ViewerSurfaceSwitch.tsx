/**
 * 責務: ビューアー本体の描画 3 経路（縦スクロール / スライドトラック / キャンバス）の出し分け。
 *       分岐条件・各経路への props・ref・イベントハンドラは `ViewerBody` から as-is 移動したもの
 *       （ハンドラはラップしていない）
 * 利用元: ViewerBody
 * 依存: ViewerVerticalScroll / ViewerSlideTrack / ViewerCanvas / useViewerOrchestrator（の戻り値を
 *       orch として受ける）/ resolveVerticalModeScale / useIsLandscape（fitEpoch 算出用）
 * 注意: fitEpoch は「回転（ボタン/物理）・向き変化のエポック」— 変化時のみ ViewerSlideTrack の
 *       スロットを remount させ、iOS が拡大方向のスロット box に fit 画像を再フィットしない問題を
 *       解消する（ページ送りでは不変）。isLandscape はここで再購読する（ViewerBody 側は
 *       showRotate/compact の算出に別途使うため、値は同じでも state は分ける。matchMedia の
 *       購読が 1 つ増えるだけで振る舞いは変わらない）。psd レイヤーの合成中
 *       （`psdLayers.pendingIds` が空でない、または合成そのものが pending）は描画 3 経路へ渡す
 *       className に `opacity-70 transition-opacity` を足し、古い合成が新しい反転に
 *       置き換わる間の一瞬の差し替えを視覚的に和らげる
 */
import { cn } from '@/lib/utils';
import { useIsLandscape } from '../../hooks/useIsLandscape';
import { resolveVerticalModeScale } from '../../hooks/viewer/useVerticalScrollLayout';
import type { useViewerOrchestrator } from '../../hooks/viewer/useViewerOrchestrator';
import type { ContentDetail } from '../../types/ui';
import type { ViewerSurfaceSettings } from '../../types/viewer';
import { ViewerCanvas } from './ViewerCanvas';
import { ViewerSlideTrack } from './ViewerSlideTrack';
import { ViewerVerticalScroll } from './ViewerVerticalScroll';

interface ViewerSurfaceSwitchProps {
  content: ContentDetail;
  orch: ReturnType<typeof useViewerOrchestrator>;
  settings: ViewerSurfaceSettings;
}

export function ViewerSurfaceSwitch({ content, orch, settings }: ViewerSurfaceSwitchProps) {
  const isLandscape = useIsLandscape();
  // 回転（ボタン/物理）・向き変化のエポック。変化時のみ ViewerSlideTrack のスロットを remount させ、
  // iOS が拡大方向のスロット box に fit 画像を再フィットしない問題を解消する（ページ送りでは不変）
  const fitEpoch = `${orch.rotate.rotation}:${isLandscape ? 'L' : 'P'}`;
  const compositing = orch.psdLayers.pendingIds.size > 0 || orch.psdLayers.composite.pending;
  const surfaceClassName = cn('absolute inset-0', compositing && 'opacity-70 transition-opacity');

  return orch.isVerticalScrollActive ? (
    <ViewerVerticalScroll
      contentId={content.id}
      totalPages={content.totalPages}
      currentPage={orch.state.pageNumber}
      naturalSizes={orch.naturalSizes}
      zoomMode={orch.zm.mode}
      modeScale={resolveVerticalModeScale(orch.zm.mode, orch.zm.modeScale)}
      fitUpscale={orch.fitUpscale.enabled}
      imageGap={settings.imageGap ?? 0}
      onPageChange={(p) => orch.dispatch({ type: 'GOTO', page: p })}
      onTap={orch.handleVerticalTap}
      onCtrlWheel={(delta, anchor) => (delta < 0 ? orch.zoomInAt(anchor) : orch.zoomOutAt(anchor))}
      snapToPageRef={orch.snapToPageRef}
      snapByRef={orch.snapByRef}
      onScrollFractionChange={orch.setScrollFraction}
      quality={orch.pageQualityResolved}
      imgRef={orch.interpolation.imgRef}
      className={surfaceClassName}
    />
  ) : orch.isTouchSurface ? (
    <ViewerSlideTrack
      ref={orch.canvasRef}
      contentId={content.id}
      currentGroup={orch.currentGroup}
      prevGroup={orch.prevGroup}
      nextGroup={orch.nextGroup}
      zoomMode={orch.zm.mode}
      imageGap={settings.imageGap ?? 0}
      naturalSizes={orch.naturalSizes}
      resolveScale={orch.resolveScale}
      direction={orch.state.direction}
      containerWidth={orch.containerSize.w}
      containerHeight={orch.containerSize.h}
      onPageChange={orch.handleSlidePageChange}
      onTap={orch.handlePagedTap}
      onCommitZoom={orch.handleCommitZoom}
      rotation={orch.rotate.rotation}
      fitEpoch={fitEpoch}
      quality={orch.pageQualityResolved}
      imgRef={orch.interpolation.imgRef}
      className={surfaceClassName}
    />
  ) : (
    <ViewerCanvas
      ref={orch.canvasRef}
      contentRef={orch.contentRef}
      contentId={content.id}
      group={orch.currentGroup}
      totalPages={content.totalPages}
      zoomLevel={orch.zoomLevel}
      panOffset={orch.panOffset}
      zoomSource={orch.zoomSource}
      isDragging={orch.isDragging}
      className={surfaceClassName}
      zoomMode={orch.zm.mode}
      imageGap={settings.imageGap ?? 0}
      naturalSizes={orch.naturalSizes}
      resolveScale={orch.resolveScale}
      containerOverflow={orch.zm.containerOverflow}
      direction={orch.state.direction}
      enterEdge={orch.state.enterEdge}
      onDoubleTap={orch.coord.toggleDotFit}
      forceCenterX={
        orch.zm.contentSize != null &&
        orch.zm.contentSize.width * orch.zm.modeScale < orch.containerSize.w
      }
      forceCenterY={
        orch.zm.contentSize != null &&
        orch.zm.contentSize.height * orch.zm.modeScale < orch.containerSize.h
      }
      quality={orch.pageQualityResolved}
      imgRef={orch.interpolation.imgRef}
      onReady={orch.handleCanvasReady}
    />
  );
}
