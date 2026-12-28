/**
 * 責務: 下部フローティングパネルの組み立て。差分グループの帯（`useDiffStrip`）とその
 *       ラベル判定を持ち、`bookmarkMark` / `spreadSelect` 等を解決して
 *       `ViewerFloatingBottomPanel` へ配線する。psd レイヤーパネル（`orch.psdLayers`）の
 *       チップ・帯 / 木を extras に組み込む
 * 利用元: ViewerBody
 * 依存: useDiffStrip / ViewerDiffChip・ViewerDiffStrip / ViewerFloatingBottomPanel / bookmarkMark /
 *       psd/ViewerLayerChip・ViewerLayerStrip・ViewerLayerTree・ViewerLayerSheet
 * 注意:
 *   - 追加のチップと帯は `extras:{chips,above}` で渡す（差分グループ・psd のレイヤーが同じ口を使う）。
 *     チップの並びは「レイヤー → 差分 → ギャラリー」（ギャラリーは `fileChip` 経由で
 *     `ViewerFloatingBottomPanel` が chips の後に描く）。レイヤーのチップは対象ページ
 *     （`orch.psdTargetPage`。表示済みの psd）があるときだけ出す
 *   - above は [レイヤー（帯 or 木）, 差分の帯] を縦に積む。レイヤー側は
 *     `orch.psdLayers.mode` で帯 or 木を出し分け、**タッチ端末では木の代わりに
 *     `ViewerLayerSheet` を `createPortal` で `document.body` へ出す**
 *     （回転サーフェスが transform を持つため、fixed 配置はその外に置く必要がある。
 *     `docs/lessons.md`「transform 祖先の中の fixed」参照）
 *   - props は 10 個で上限。psd 関連の追加データは新しい prop を増やさず `orch.psdLayers` /
 *     `orch.psdTargetPage` / `orch.isTouchSurface`（既存の `orch` 経由）から読む
 */
import { useMemo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDiffStrip } from '../../hooks/viewer/useDiffStrip';
import { ViewerFloatingBottomPanel } from './ViewerFloatingBottomPanel';
import { ViewerDiffChip } from './ViewerDiffChip';
import { ViewerDiffStrip } from './ViewerDiffStrip';
import { ViewerLayerChip } from './psd/ViewerLayerChip';
import { ViewerLayerStrip } from './psd/ViewerLayerStrip';
import { ViewerLayerTree } from './psd/ViewerLayerTree';
import { ViewerLayerSheet } from './psd/ViewerLayerSheet';
import { resolveBookmarkMark } from './bookmarkMark';
import { diffPageKey, spansMultipleContents } from '../../utils/diffGroups';
import type { ContentDetail } from '../../types/ui';
import type { useViewerOrchestrator } from '../../hooks/viewer/useViewerOrchestrator';
import type { usePageInfoFlow } from '../../hooks/viewer/usePageInfoFlow';
import type { useViewerBookmarks } from '../../hooks/viewer/useViewerBookmarks';
import type { resolveVariantMembers } from '../../utils/variantDisplay';

interface ViewerBottomAreaProps {
  content: ContentDetail;
  orch: ReturnType<typeof useViewerOrchestrator>;
  flow: ReturnType<typeof usePageInfoFlow>;
  bk: ReturnType<typeof useViewerBookmarks>;
  currentPages: number[];
  displayPages: readonly number[];
  variantMembers: ReturnType<typeof resolveVariantMembers>;
  compact: boolean;
  showFullscreen: boolean;
  showRotate: boolean;
}

export function ViewerBottomArea({
  content,
  orch,
  flow,
  bk,
  currentPages,
  displayPages,
  variantMembers,
  compact,
  showFullscreen,
  showRotate
}: ViewerBottomAreaProps) {
  const bookmarkedPages = useMemo(
    () => new Set(bk.bookmarks.map((b) => b.positionStart)),
    [bk.bookmarks]
  );

  // フィルムストリップ（差分グループの帯・承認案 B-1）
  const diffStrip = useDiffStrip({
    contentId: content.id,
    currentPage: orch.state.pageNumber,
    groups: orch.diffGroups.groups,
    loaded: orch.diffGroups.loaded,
    onGoto: orch.handleGoto
  });
  // グループのページが別バリアントにまたがるときだけバリアントラベルを出す
  // （家族のメンバー数で判定すると、ページを持たない音声バリアントがいるだけで全サムネに「main」が付く）
  const labelsEnabled = spansMultipleContents(orch.diffGroups.groups);
  const variantLabelFor = useMemo(() => {
    const byId = new Map(variantMembers.map((m) => [m.id, m.displayLabel]));
    return (contentId: number): string | undefined =>
      labelsEnabled ? byId.get(contentId) : undefined;
  }, [variantMembers, labelsEnabled]);
  const diffChip = diffStrip.group ? (
    <ViewerDiffChip
      count={diffStrip.count}
      index={diffStrip.index}
      active={diffStrip.open}
      onClick={diffStrip.toggle}
    />
  ) : null;
  const diffStripPanel =
    diffStrip.visible && diffStrip.group ? (
      <ViewerDiffStrip
        pages={diffStrip.group.pages}
        currentKey={diffPageKey({ contentId: content.id, page: orch.state.pageNumber })}
        variantLabelFor={variantLabelFor}
        onJump={diffStrip.jump}
        onClose={diffStrip.close}
      />
    ) : null;

  // レイヤーのチップは対象ページ（表示済みの psd）があるときだけ出す
  const layerChip =
    orch.psdTargetPage !== null ? (
      <ViewerLayerChip active={orch.psdLayers.open} onClick={orch.psdLayers.toggleOpen} />
    ) : null;

  const targetPage = orch.psdTargetPage ?? 0;
  const layerAbove: ReactNode = orch.psdLayers.visible ? (
    orch.psdLayers.mode === 'chips' ? (
      <ViewerLayerStrip {...orch.psdLayers} />
    ) : orch.isTouchSurface ? null : ( // touch: below の portal（ViewerLayerSheet）で出す
      <ViewerLayerTree {...orch.psdLayers} contentId={content.id} page={targetPage} />
    )
  ) : null;

  const layerSheetPortal =
    orch.psdLayers.visible && orch.psdLayers.mode === 'tree' && orch.isTouchSurface
      ? createPortal(
          <ViewerLayerSheet {...orch.psdLayers} contentId={content.id} page={targetPage} open />,
          document.body
        )
      : null;

  const above =
    layerAbove || diffStripPanel ? (
      <div className='flex flex-col gap-2'>
        {layerAbove}
        {diffStripPanel}
      </div>
    ) : null;

  return (
    <>
      <ViewerFloatingBottomPanel
        pageNumber={orch.state.pageNumber}
        totalPages={content.totalPages}
        displayPages={displayPages}
        sliderDir={orch.sliderDir}
        visible={orch.barsVisible}
        onGoto={orch.handleGoto}
        sliderValue={orch.isVerticalScrollActive ? orch.scrollFraction : undefined}
        fileChip={{ onOpen: () => flow.openList('pages') }}
        extras={{
          chips: (
            <>
              {layerChip}
              {diffChip}
            </>
          ),
          above
        }}
        // begin は対象を引数に取るので、クリックの MouseEvent をそのまま渡さない
        onOpenPageInfo={() => flow.begin('bookmark')}
        onOpenPageAttributes={() => flow.begin('attribute')}
        bookmarkMark={resolveBookmarkMark(currentPages, orch.state.direction, (p) =>
          bk.bookmarks.some((b) => b.positionStart === p)
        )}
        spreadSelect={{
          target: flow.selecting ? flow.target : null,
          displayPages,
          bookmarkedPages,
          onSelect: flow.selectPage,
          onCancel: flow.cancel
        }}
        zoomMode={orch.zm.mode}
        effectiveScalePercent={
          orch.isVerticalScrollActive
            ? orch.verticalEffectiveScale * orch.dpr * 100
            : orch.coord.effectiveScale * orch.dpr * 100
        }
        canZoomIn={orch.coord.canZoomIn}
        canZoomOut={orch.coord.canZoomOut}
        onZoomIn={orch.zoomInAt}
        onZoomOut={orch.zoomOutAt}
        onSetZoomMode={orch.zm.setMode}
        isFullscreen={orch.state.isFullscreen}
        onToggleFullscreen={orch.handleFullscreen}
        showFullscreen={showFullscreen}
        showRotate={showRotate}
        rotated={orch.rotate.rotated}
        onToggleRotate={orch.rotate.toggle}
        compact={compact}
      />
      {layerSheetPortal}
    </>
  );
}
