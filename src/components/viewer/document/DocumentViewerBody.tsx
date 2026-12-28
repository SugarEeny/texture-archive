import { useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDocumentViewerOrchestrator } from '../../../hooks/viewer/document/useDocumentViewerOrchestrator';
import { useDelayedFlag } from '../../../hooks/viewer/document/useDelayedFlag';
import { useIsLandscape } from '../../../hooks/useIsLandscape';
import { useTouchSurface } from '../../../hooks/useTouchSurface';
import { useNativeFullscreen } from '../../../hooks/viewer/useNativeFullscreen';
import type { ContentDetail } from '../../../types/ui';
import { bookmarkListMetaAt } from '../../../utils/document/bookmarkListMeta';
import { DOCUMENT_THEME_COLORS } from '../../../utils/document/viewerSettings';
import { ViewerCompletionOverlay } from '../ViewerCompletionOverlay';
import { ViewerErrorScreen } from '../ViewerErrorScreen';
import { ViewerFloatingTopBar } from '../ViewerFloatingTopBar';
import { ViewerRelationMenu } from '../ViewerRelationMenu';
import { getAuthorSubtitle } from '../viewerSubtitle';
import type { DocumentAnnotationTarget } from './DocumentAnnotationModal';
import { DocumentBottomBar } from './DocumentBottomBar';
import { DocumentDirectionIndicator } from './DocumentDirectionIndicator';
import { DocumentInfoBand } from './DocumentInfoBand';
import { DocumentLoadingSpinner } from './DocumentLoadingSpinner';
import { DocumentSelectionMenu } from './DocumentSelectionMenu';
import { DocumentSurface } from './DocumentSurface';
import { DocumentViewerModals } from './DocumentViewerModals';
import { usePublishViewerBarsVisible } from '../../../utils/viewerBarsVisibility';

/** 文章ビューアー（epub / 青空文庫 txt）のルート。全状態はオーケストレータに委譲する。 */
export function DocumentViewerBody({ content }: { content: ContentDetail }) {
  const vm = useDocumentViewerOrchestrator(content);
  const { model, settings, nav, modals, bar } = vm;
  // 連続再生の帯をバーと一緒に出し入れする
  usePublishViewerBarsVisible(bar.visible);
  const [annotationTarget, setAnnotationTarget] = useState<DocumentAnnotationTarget | null>(null);
  const fullscreen = useNativeFullscreen();
  const navigate = useNavigate();
  // スマホ横画面は compact レイアウト（画像ビューアーと同方針。文章は CSS 回転を持たない）
  const isTouchSurface = useTouchSurface();
  const isLandscape = useIsLandscape();
  const compact = isTouchSurface && isLandscape;

  const theme = DOCUMENT_THEME_COLORS[settings.theme];
  // 本文取得後のレイアウト確定待ち（本文を伏せている間）にスピナーを重ねる。温間ロードでの
  // 一瞬の点滅を避けるため 200ms 継続してから出す
  const settleSpinnerVisible = useDelayedFlag(!vm.restoreSettled, 200);

  const openAnnotationAt = (offset: number, bookmarkId: number | null, comment: string) => {
    if (!model) return;
    setAnnotationTarget({
      offset,
      bookmarkId,
      comment,
      snippet: bookmarkListMetaAt(model, offset).excerpt
    });
    modals.setAnnotationOffset(offset);
  };

  if (vm.isLoading) {
    return (
      <FullScreenMessage>
        <DocumentLoadingSpinner label='本文を読み込み中...' />
      </FullScreenMessage>
    );
  }
  if (vm.error || !model || !vm.file) {
    return (
      <ViewerErrorScreen message={vm.error ?? '本文を表示できません'} contentId={content.id} />
    );
  }

  const { infoBands } = vm;
  // 横書きの連続スクロールは本文が情報帯と地続きに見えるため、境目に控えめな細線を入れて分ける
  // （計測コンテナ＝DocumentSurface には border を足さない: content box が変わり再レイアウトを招く）。
  // 位置はコンテナ上下端＝情報帯の直下/直上。帯が無い段は分ける対象が無いので線も出さない
  const showScrollBoundary =
    settings.pageMode === 'scroll' && settings.writingMode === 'horizontal';

  return (
    <div
      className='fixed inset-x-0 top-0 h-[var(--app-height)] select-text'
      style={
        {
          background: theme.background,
          color: theme.color,
          // 情報帯の高さ。本文コンテナはこの分も内側へ inset される（帯が無い段は 0px）
          '--doc-info-top': infoBands.topHeight,
          '--doc-info-bottom': infoBands.bottomHeight
        } as CSSProperties
      }
    >
      {infoBands.top && (
        <DocumentInfoBand
          side='top'
          left={infoBands.top.left}
          center={infoBands.top.center}
          right={infoBands.top.right}
        />
      )}

      {/* 背景はルート側で全面に塗る。計測コンテナと本文の描画は DocumentSurface に委譲 */}
      <DocumentSurface vm={vm} model={model} onTap={vm.onTapSurface} />

      {/* レイアウト確定待ち（本文を伏せている間）はテーマ背景の上に中央スピナー */}
      {settleSpinnerVisible && (
        <div className='pointer-events-none absolute inset-0 flex items-center justify-center z-40'>
          <DocumentLoadingSpinner />
        </div>
      )}

      {/* 開いた直後・書字方向/送り方式の変更時に読み進む方向を短時間オーバーレイ表示 */}
      <DocumentDirectionIndicator
        writingMode={settings.writingMode}
        pageMode={settings.pageMode}
        visible={vm.directionVisible}
      />

      {infoBands.bottom && (
        <DocumentInfoBand
          side='bottom'
          left={infoBands.bottom.left}
          center={infoBands.bottom.center}
          right={infoBands.bottom.right}
        />
      )}

      {showScrollBoundary && infoBands.top && (
        <div
          data-testid='document-scroll-divider-top'
          aria-hidden
          className='pointer-events-none absolute left-[var(--viewer-safe-left)] right-[var(--viewer-safe-right)] top-[calc(var(--viewer-safe-top)+var(--doc-info-top))] h-px bg-current opacity-[0.12]'
        />
      )}
      {showScrollBoundary && infoBands.bottom && (
        <div
          data-testid='document-scroll-divider-bottom'
          aria-hidden
          className='pointer-events-none absolute left-[var(--viewer-safe-left)] right-[var(--viewer-safe-right)] bottom-[calc(var(--viewer-safe-bottom)+var(--doc-info-bottom))] h-px bg-current opacity-[0.12]'
        />
      )}

      <DocumentSelectionMenu visible={vm.selection !== null} onAddBookmark={vm.addRangeBookmark} />

      <ViewerFloatingTopBar
        title={vm.viewerTitle.mainTitle}
        subtitle={getAuthorSubtitle(content)}
        visible={bar.visible}
        onClose={vm.requestClose}
        onOpenSettings={() => modals.setSettingsOpen(true)}
        variantLabel={vm.viewerTitle.suffix ?? undefined}
        onOpenVariants={vm.viewerTitle.hasSwitcher ? () => modals.setVariantOpen(true) : undefined}
        compact={compact}
        contentId={content.id}
        relationMenu={
          <ViewerRelationMenu
            content={content}
            visible={bar.visible}
            compact={compact}
            saveReturnPosition={() => ({ pos: String(nav.anchorOffset) })}
          />
        }
      />

      <DocumentBottomBar
        visible={bar.visible}
        globalPage={nav.globalPage}
        secondPage={vm.secondPage}
        totalPages={nav.totalPages}
        isTotalExact={nav.isTotalExact}
        progressPercent={vm.progressPercent}
        showPageNumbers={vm.progressDisplay === 'page'}
        onSeekPercent={vm.seekPercent}
        onOpenToc={() => modals.setTocOpen(true)}
        onOpenSearch={() => modals.setSearchOpen(true)}
        onAddBookmark={() => openAnnotationAt(nav.anchorOffset, null, '')}
        settings={settings}
        onChangeSettings={vm.updateSettings}
        fullscreen={fullscreen}
        compact={compact}
      />

      <DocumentViewerModals
        vm={vm}
        annotationTarget={annotationTarget}
        onOpenAnnotation={openAnnotationAt}
        onCloseAnnotation={() => modals.setAnnotationOffset(null)}
      />

      <ViewerCompletionOverlay
        open={vm.completion.open}
        content={content}
        onClose={vm.completion.close}
        onReturnToList={vm.requestClose}
        onNavigate={navigate}
      />
    </div>
  );
}

function FullScreenMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className='flex h-[var(--app-height)] items-center justify-center bg-black text-on-art-fg'>
      {children}
    </div>
  );
}
