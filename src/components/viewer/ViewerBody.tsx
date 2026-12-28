/**
 * 責務: ビューアー本体の殻。orch/modals/flow/bk/pa 等を束ね、描画サーフェス
 *       （`ViewerSurfaceSwitch`）・フローティング UI・モーダル群を並べる。
 *       `ViewerPageSourceContext.Provider` を最外殻に置き、ページ画像の描画（`ViewerPageImage`）
 *       が `orch.pageSource` を通じて何を出すかを解決できるようにする
 * 利用元: ContentsReadPage
 * 依存: useViewerOrchestrator（メタフック。pageSource・psdReveal もここから得る）/
 *       ViewerSurfaceSwitch（描画 3 経路）/ ViewerFloatingTopBar・ViewerBottomArea /
 *       ViewerBodyModals / ViewerPageSourceContext
 * 注意: 描画 3 経路（縦スクロール / スライドトラック / キャンバス）の分岐は
 *       `ViewerSurfaceSwitch` に、下部フローティングパネルの組み立ては `ViewerBottomArea` に
 *       切り出し済み（振る舞いは変えていない）
 */
import { useMemo, useRef } from 'react';
import { useViewerOrchestrator } from '../../hooks/viewer/useViewerOrchestrator';
import { ViewerRotationContext } from '../../contexts/ViewerRotationContext';
import { ViewerPageSourceContext } from '../../contexts/ViewerPageSourceContext';
import { useViewerModals } from '../../hooks/viewer/useViewerModals';
import { ViewerSurfaceSwitch } from './ViewerSurfaceSwitch';
import { ViewerFloatingTopBar } from './ViewerFloatingTopBar';
import { ViewerRelationMenu } from './ViewerRelationMenu';
import { ViewerBottomArea } from './ViewerBottomArea';
import { ViewerBodyModals } from './ViewerBodyModals';
import { useViewerBookmarks } from '../../hooks/viewer/useViewerBookmarks';
import { usePageAnnotations } from '../../hooks/viewer/usePageAnnotations';
import { usePageInfoFlow } from '../../hooks/viewer/usePageInfoFlow';
import { ViewerZoomModeIndicator } from './ViewerZoomModeIndicator';
import { ViewerDirectionIndicator } from './ViewerDirectionIndicator';
import type { ContentDetail } from '../../types/ui';
import type { ViewerSurfaceSettings } from '../../types/viewer';
import { resolveVariantMembers, resolveViewerTitle } from '../../utils/variantDisplay';
import { useVariantSwitchNavigation } from '../../hooks/viewer/useVariantSwitchNavigation';
import { useDisablePageZoom } from '../../hooks/useDisablePageZoom';
import { useTouchSurface } from '../../hooks/useTouchSurface';
import { useIsLandscape } from '../../hooks/useIsLandscape';
import { canUseNativeFullscreen } from '../../utils/fullscreen';
import { getGroupPages, orderPagesForDisplay } from '../../hooks/viewer/pageGrouping';
import { getAuthorSubtitle } from './viewerSubtitle';
import { ViewerLandingOverlay } from './ViewerLandingOverlay';
import { usePublishViewerBarsVisible } from '../../utils/viewerBarsVisibility';

interface ViewerBodyProps {
  content: ContentDetail;
  settings: ViewerSurfaceSettings;
  updateSettings: (s: ViewerSurfaceSettings) => Promise<void>;
}

export function ViewerBody({ content, settings, updateSettings }: ViewerBodyProps) {
  useDisablePageZoom();
  const isTouchSurface = useTouchSurface();
  const isLandscape = useIsLandscape();
  // タッチ縦画面のみ回転ボタンを表示（回転中も matchMedia は縦のままなので出続ける）
  const showRotate = isTouchSurface && !isLandscape;
  // iOS 等 Fullscreen API 非対応環境ではボタンを非表示（値は実行環境で不変のため useMemo で1回だけ算出）
  const showFullscreen = useMemo(() => canUseNativeFullscreen(), []);
  const modals = useViewerModals();
  // orch より後で flow が確定するため ref で 1 レンダーラグなしに合流する。
  // active（左右選択を含む）はキー抑止と離脱ガード用、modal（モーダルだけ）は回転解除用
  const flowRef = useRef({ active: false, modal: false });
  const orch = useViewerOrchestrator({
    content,
    settings,
    updateSettings,
    isModalOpen: modals.anyModalOpen || flowRef.current.active,
    // 左右選択のポップメニューは回転サーフェスの中に出るので回転を解除しない
    suspendRotation: modals.anyModalOpen || flowRef.current.modal
  });

  // スマホ横画面 or CSS 回転中は compact レイアウト（単一情報源: orch 確定後に算出）
  const compact = isTouchSurface && (isLandscape || orch.rotate.rotated);

  const bk = useViewerBookmarks(content.id, content.bookmarks);
  const pa = usePageAnnotations(content.id);
  const currentPages = useMemo(
    () => (orch.currentGroup ? getGroupPages(orch.currentGroup) : [orch.state.pageNumber]),
    [orch.currentGroup, orch.state.pageNumber]
  );

  const displayPages = useMemo(
    () => orderPagesForDisplay(currentPages, orch.state.direction),
    [currentPages, orch.state.direction]
  );

  const flow = usePageInfoFlow({
    currentPages,
    direction: orch.state.direction,
    barsVisible: orch.barsVisible,
    setBarsVisible: orch.setBarsVisible
  });
  // 連続再生の帯をバーと一緒に出し入れする
  usePublishViewerBarsVisible(orch.barsVisible);
  // 次レンダーの isModalOpen / suspendRotation のために同期的に更新
  flowRef.current = {
    active: flow.selecting || flow.open || flow.listOpen,
    modal: flow.open || flow.listOpen
  };

  const selectVariant = useVariantSwitchNavigation(() => modals.setVariantOpen(false));

  const variantMembers = useMemo(
    () => resolveVariantMembers(content.variantGroup, content.id),
    [content.variantGroup, content.id]
  );
  const viewerTitle = useMemo(
    () =>
      resolveViewerTitle(content.title, content.variantGroup, content.id, content.parentContent),
    [content.title, content.variantGroup, content.id, content.parentContent]
  );

  return (
    <ViewerPageSourceContext.Provider value={orch.pageSource}>
      <ViewerRotationContext.Provider value={orch.rotate.rotation}>
        <div
          ref={orch.viewportRef}
          className='fixed inset-x-0 top-0 h-[var(--app-height)] z-[60] bg-black'
          style={orch.rotate.surfaceStyle}
        >
          <ViewerSurfaceSwitch content={content} orch={orch} settings={settings} />
          {/* ?page=N の着地が確定するまで暫定の組み方のページを見せない（→ useLandingCorrection） */}
          {!orch.hintsReady && <ViewerLandingOverlay />}
          {orch.overlayMode && (
            <ViewerZoomModeIndicator mode={orch.overlayMode} visible={orch.overlayVisible} />
          )}
          <ViewerDirectionIndicator
            direction={orch.state.direction}
            pageMode={orch.state.pageMode}
            visible={orch.directionVisible}
          />
          <ViewerFloatingTopBar
            title={viewerTitle.mainTitle}
            subtitle={getAuthorSubtitle(content)}
            visible={orch.barsVisible}
            onClose={orch.handleClose}
            onOpenSettings={() => modals.setSettingsOpen(true)}
            variantLabel={viewerTitle.suffix ?? undefined}
            onOpenVariants={viewerTitle.hasSwitcher ? () => modals.setVariantOpen(true) : undefined}
            compact={compact}
            contentId={content.id}
            relationMenu={
              <ViewerRelationMenu content={content} visible={orch.barsVisible} compact={compact} />
            }
          />
          <ViewerBottomArea
            content={content}
            orch={orch}
            flow={flow}
            bk={bk}
            currentPages={currentPages}
            displayPages={displayPages}
            variantMembers={variantMembers}
            compact={compact}
            showFullscreen={showFullscreen}
            showRotate={showRotate}
          />
          <ViewerBodyModals
            content={content}
            settings={settings}
            orch={orch}
            modals={modals}
            flow={flow}
            bk={bk}
            pa={pa}
            currentPages={currentPages}
            variantMembers={variantMembers}
            selectVariant={selectVariant}
          />
        </div>
      </ViewerRotationContext.Provider>
    </ViewerPageSourceContext.Provider>
  );
}
