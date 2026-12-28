import { useEffect, useMemo, useRef } from 'react';
import type { ContentDetail } from '../../../types/ui';
import { useTouchSurface } from '../../../hooks/useTouchSurface';
import { useIsLandscape } from '../../../hooks/useIsLandscape';
import { canUseNativeFullscreen } from '../../../utils/fullscreen';
import { useVideoViewerOrchestrator } from '../../../hooks/viewer/useVideoViewerOrchestrator';
import { ViewerRotationContext } from '../../../contexts/ViewerRotationContext';
import { usePersistentVideo } from '../../../contexts/PersistentVideoContext';
import { ViewerFloatingTopBar } from '../ViewerFloatingTopBar';
import { ViewerRelationMenu } from '../ViewerRelationMenu';
import { readMediaTime } from '../../../utils/mediaClock';
import { VideoCenterTransport } from './VideoCenterTransport';
import { VideoControlsBar } from './VideoControlsBar';
import { VideoStatusOverlay } from './VideoStatusOverlay';
import { VideoSpeedOverlay } from './VideoSpeedOverlay';
import { VideoVolumeOverlay } from './VideoVolumeOverlay';
import { VideoPipErrorOverlay } from './VideoPipErrorOverlay';
import { getAuthorSubtitle } from '../viewerSubtitle';
import { VideoViewerModals } from './VideoViewerModals';
import { VideoLoopDetail } from './VideoLoopDetail';
import { usePublishViewerBarsVisible } from '../../../utils/viewerBarsVisibility';
import { useBookmarkListMediaAdvance } from '../../../hooks/viewer/useBookmarkListMediaAdvance';

interface VideoViewerBodyProps {
  content: ContentDetail;
}

/** 動画ビューアー本体。合成フック(orchestrator)の状態を画像ビューアー流の自作 UI に描画する。 */
export function VideoViewerBody({ content }: VideoViewerBodyProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const slotRef = useRef<HTMLDivElement | null>(null);
  const pv = usePersistentVideo();
  const { mountInto, returnHome } = pv;
  const v = useVideoViewerOrchestrator(content, containerRef);
  // 継ぎ目の試聴の前に主の再生を止める（再生中のときだけ。togglePlay は反転なので）
  const pauseMain = () => {
    if (v.c.playing) v.c.togglePlay();
  };
  const isTouchSurface = useTouchSurface();
  // ブックマークリストの連続再生（区間の終わり・点の設定で次の項目へ）
  useBookmarkListMediaAdvance({
    mediaRef: pv.videoRef,
    contentId: content.id,
    fileIndex: v.fileIndex,
    loopActive: v.loop.range.phase !== 'off'
  });
  // 連続再生の帯をバーと一緒に出し入れする
  usePublishViewerBarsVisible(v.barsVisible);

  // 関連作品へ移る前の位置。戻ったときに同じファイルの同じ時刻から開く
  const returnPosition = () => {
    const video = pv.videoRef.current;
    return {
      file: String(v.fileIndex),
      t: video ? String(Math.round(readMediaTime(video) * 1000)) : null,
      restart: null,
      seek: null
    };
  };

  // A-B 区間を「しおりとして保存」する。loopRange は秒・しおりは ms なのでここで換算する
  const saveLoopAsBookmark = () => {
    const { a, b } = v.loop.range;
    if (a == null || b == null) return;
    v.bm.openRange(Math.round(a * 1000), Math.round(b * 1000));
  };

  // 永続 <video> をこのビューアーのスロットへ再ペアレント。離脱時は home host へ戻す。
  // セッションを閉じるかどうかはここでは判断しない（PiP 中に unmount 契機で無条件に
  // closeSession すると PiP 継続が壊れるため）。停止/継続の唯一の判断は
  // PersistentVideoContext の route-invariant effect（location 変化）に集約している。
  // pv オブジェクト自体は再生中の状態更新のたびに再生成されるため、依存には
  // useCallback で安定な mountInto/returnHome のみを使う（pv 全体にすると毎レンダー
  // 再実行されてしまう）。
  useEffect(() => {
    const el = slotRef.current;
    if (el) mountInto(el);
    return () => {
      returnHome();
    };
  }, [mountInto, returnHome]);

  const isLandscape = useIsLandscape();
  // スマホ横画面 or CSS 回転中は compact レイアウト（単一情報源: v 確定後に算出）
  const compact = isTouchSurface && (isLandscape || v.rotate.rotated);
  // タッチ縦画面のみ回転ボタンを表示
  const showRotate = isTouchSurface && !isLandscape;
  // iOS 等 Fullscreen API 非対応環境ではボタンを非表示（値は実行環境で不変のため useMemo で1回だけ算出）
  const showFullscreen = useMemo(() => canUseNativeFullscreen(), []);

  return (
    <ViewerRotationContext.Provider value={v.rotate.rotation}>
      <div
        ref={containerRef}
        className='fixed inset-x-0 top-0 h-[var(--app-height)] z-[60] bg-black'
        style={v.rotate.surfaceStyle}
      >
        {/* 永続 <video>（PersistentVideoContext）の再ペアレント先 */}
        <div ref={slotRef} />
        <VideoCenterTransport
          visible={v.barsVisible && !v.loading}
          playing={v.c.playing}
          onToggle={v.c.togglePlay}
          nav={v.nav}
        />
        <ViewerFloatingTopBar
          title={v.viewerTitle.mainTitle}
          subtitle={getAuthorSubtitle(content)}
          visible={v.barsVisible}
          onClose={v.close}
          onOpenSettings={() => v.setSettingsOpen(true)}
          variantLabel={v.viewerTitle.suffix ?? undefined}
          onOpenVariants={v.viewerTitle.hasSwitcher ? () => v.setVariantOpen(true) : undefined}
          compact={compact}
          contentId={content.id}
          relationMenu={
            <ViewerRelationMenu
              content={content}
              visible={v.barsVisible}
              compact={compact}
              saveReturnPosition={returnPosition}
            />
          }
        />
        <VideoControlsBar
          visible={v.barsVisible}
          compact={compact}
          c={v.c}
          fps={v.fps}
          quality={v.quality}
          qualities={v.qualities}
          onQuality={v.changeQuality}
          isFullscreen={v.isFullscreen}
          onToggleFullscreen={v.toggleFullscreen}
          showFullscreen={showFullscreen}
          bookmarks={v.bm.bookmarks}
          hasAnnotation={v.bm.bookmarks.some((b) =>
            v.ma.annotations.has(`${b.fileIndex}:${b.positionStart}`)
          )}
          onOpenInfo={v.bm.openInfo}
          fileChip={v.fileChip}
          showRotate={showRotate}
          rotated={v.rotate.rotated}
          onToggleRotate={v.rotate.toggle}
          audio={v.audio}
          pip={v.pip}
          onBackground={v.backgroundPlay}
          loop={v.loop}
          onSaveBookmark={saveLoopAsBookmark}
          onOpenDetail={v.loopDetail.openDetail}
        />
        <VideoLoopDetail
          open={v.loopDetail.open}
          onClose={v.loopDetail.close}
          content={content}
          fileIndex={v.fileIndex}
          audioIndex={v.audio.current ?? 0}
          duration={v.c.duration}
          fps={v.fps}
          title={v.viewerTitle.mainTitle}
          loop={v.loop}
          onBeforeSeamPreview={pauseMain}
        />
        <VideoViewerModals
          bm={v.bm}
          ma={v.ma}
          videoRef={pv.videoRef}
          contentId={content.id}
          fileIndex={v.fileIndex}
          currentMs={Math.round(v.c.currentTime * 1000)}
          onGoto={v.gotoBookmark}
          onLoop={v.loop.startFromBookmark}
          files={content.files}
          onSelectFile={v.selectFile}
          variantOpen={v.variantOpen}
          setVariantOpen={v.setVariantOpen}
          variantMembers={v.variantMembers}
          onSelectVariant={v.selectVariant}
          settingsOpen={v.settingsOpen}
          setSettingsOpen={v.setSettingsOpen}
        />
        <VideoSpeedOverlay rate={v.speedOverlay.overlayRate} visible={v.speedOverlay.visible} />
        <VideoVolumeOverlay
          percent={v.volumeOverlay.overlayPercent}
          muted={v.volumeOverlay.overlayMuted}
          visible={v.volumeOverlay.visible}
        />
        <VideoStatusOverlay loading={v.loading} error={v.error} />
        <VideoPipErrorOverlay error={v.pip.error} onDismiss={v.pip.dismissError} />
      </div>
    </ViewerRotationContext.Provider>
  );
}
