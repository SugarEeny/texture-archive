import { useState } from 'react';
import { AudioArtworkBackdrop } from './AudioArtworkBackdrop';
import { AudioNowPlayingCard } from './AudioNowPlayingCard';
import { AudioQueuePanel } from './AudioQueuePanel';
import { AudioSidePanel, type AudioSideTab } from './AudioSidePanel';
import { AudioBookmarkListBody } from './AudioBookmarkListBody';
import { AudioTransportBar } from './AudioTransportBar';
import { AudioSettingsDialog } from './AudioSettingsDialog';
import { AudioViewerHeader } from './AudioViewerHeader';
import { AudioLoopDetail } from './AudioLoopDetail';
import { ViewerVariantModal } from '../ViewerVariantModal';
import { ViewerRelationMenu } from '../ViewerRelationMenu';
import { MomentInfoModal } from '../MomentInfoModal';
import { useAudioViewerOrchestrator } from '../../../hooks/viewer/useAudioViewerOrchestrator';
import { useAudioNowPlaying } from '../../../hooks/viewer/useAudioNowPlaying';
import { useIsMobileLayout } from '../../../hooks/useIsMobileLayout';
import { useBookmarkListMediaAdvance } from '../../../hooks/viewer/useBookmarkListMediaAdvance';
import { useBookmarkListPlayback } from '../../../utils/bookmarkListPlaybackStore';
import { bandReservedHeight } from '../../bookmarkList/bookmarkListBandLayout';
import type { ContentDetail } from '../../../types/ui';

/**
 * 音楽ビューアー本体。PC は左=再生中カード / 右=キュー（独立スクロール）の2カラム、
 * SP は 横並びカード（固定）/ タブ / 一覧（中身だけスクロール）の縦積み。下部にトランスポートバー固定。
 */
export function AudioViewerBody({ content }: { content: ContentDetail }) {
  const o = useAudioViewerOrchestrator(content);
  // 継ぎ目の試聴の前に主の再生を止める（再生中のときだけ。togglePlay は反転なので）
  const pauseMain = () => {
    if (o.c.playing) o.c.togglePlay();
  };
  const isMobile = useIsMobileLayout();
  // 連続再生の帯は見出しの下に浮くので、その間は本文を帯の高さぶん下げる（再生中カードに重ねない）
  const bandActive = useBookmarkListPlayback() !== null;
  const [sideTab, setSideTab] = useState<AudioSideTab>('queue');
  const {
    queue,
    currentIndex,
    currentItem,
    playAt,
    removeAt,
    reorder,
    clearQueue,
    prev,
    next,
    repeatMode,
    cycleRepeatMode
  } = o.q;

  const np = useAudioNowPlaying({
    content,
    queue,
    currentIndex,
    currentItem,
    bookmarks: o.moment.bookmarks,
    toggleTrack: o.moment.toggleTrack,
    trackBusy: o.moment.trackBusy
  });

  // 混在キューで別作品を再生中はその作品のバリアント情報を持たないため、
  // 再生中トラックのタイトルだけを出してバリアント切り替えは隠す
  const playingOther = currentItem != null && currentItem.contentId !== content.id;
  // ブックマークリストの連続再生（区間・曲の終わり・点の設定で次の項目へ）
  useBookmarkListMediaAdvance({
    mediaRef: o.q.audioRef,
    contentId: currentItem?.contentId ?? null,
    fileIndex: o.currentFileIndex,
    loopActive: o.loop.range.phase !== 'off'
  });
  const hasSwitcher = !playingOther && o.viewerTitle.hasSwitcher;

  // content.bookmarks はビューアーが開いている作品のものしか持たないため、他作品再生中は
  // しおり導線を出さない（動画側で annotation を引くのと同じ流儀: ${fileIndex}:${positionMs}）
  const annotation = o.moment.editingBookmark
    ? o.ma.annotations.get(
        `${o.moment.editingBookmark.fileIndex}:${o.moment.editingBookmark.positionStart}`
      )
    : null;

  // 関連作品へ移る前の位置。戻ったときに同じ曲の同じ時刻から開く
  const returnPosition = () => ({
    file: String(o.currentFileIndex),
    t: String(Math.round(o.c.currentTime * 1000)),
    restart: null,
    seek: null
  });

  // A-B 区間リピートの「しおりとして保存」。loop.range は秒、openRange は ms を受け取るため
  // ここで変換する（未確定の a/b==null は起こらないはずだが型のため防御）
  const saveLoopAsBookmark = () => {
    const { a, b } = o.loop.range;
    if (a == null || b == null) return;
    o.moment.openRange(Math.round(a * 1000), Math.round(b * 1000));
  };

  return (
    // 地がジャケットの色で変わるので、ホバー（--accent）はこの中だけ「地に文字色を 8% 重ねる」色にする。
    // 固定色だと地と同じ明るさになる所でホバーが消える（design_system §6 の例外）
    <div className='fixed inset-0 z-50 flex flex-col bg-background text-foreground [--accent:color-mix(in_oklch,var(--foreground)_8%,transparent)]'>
      {/* ジャケットの色のグラデーションをヘッダーから再生バーの裏まで 1 枚で敷く（design_system §1.6.1） */}
      <AudioArtworkBackdrop palette={np.palette} />
      <AudioViewerHeader
        title={playingOther ? currentItem.contentTitle : o.viewerTitle.mainTitle}
        variantLabel={playingOther ? undefined : (o.viewerTitle.suffix ?? undefined)}
        onOpenVariants={hasSwitcher ? () => o.setVariantOpen(true) : undefined}
        onClose={o.close}
        onOpenSettings={() => o.setSettingsOpen(true)}
        contentId={content.id}
        onAddBookmark={playingOther ? undefined : o.moment.openInfo}
        relationMenu={
          // 他作品の再生中は題名がその作品になるので、開いた作品の関連は出さない
          playingOther ? undefined : (
            <ViewerRelationMenu
              content={content}
              saveReturnPosition={returnPosition}
              triggerClassName=''
              contentClassName='right-2'
            />
          )
        }
      />
      <AudioSettingsDialog open={o.settingsOpen} onOpenChange={o.setSettingsOpen} />
      <ViewerVariantModal
        open={o.variantOpen}
        onOpenChange={o.setVariantOpen}
        members={o.variantMembers}
        onSelect={o.selectVariant}
      />
      <MomentInfoModal
        open={o.moment.infoOpen}
        onOpenChange={o.moment.setInfoOpen}
        startMs={o.moment.startMs}
        bookmark={o.moment.editingBookmark}
        initialEndMs={o.moment.initialEndMs}
        annotation={annotation}
        onSaveMoment={o.moment.saveMoment}
        onDeleteMoment={o.moment.deleteMoment}
      />
      <AudioLoopDetail
        open={o.loopDetail.open}
        onClose={o.loopDetail.close}
        currentItem={currentItem}
        duration={o.c.duration}
        loop={o.loop}
        onBeforeSeamPreview={pauseMain}
      />
      <div
        data-testid='audio-viewer-main'
        className='flex min-h-0 flex-1 flex-col md:flex-row md:overflow-hidden'
        style={bandActive ? { paddingTop: bandReservedHeight(isMobile) } : undefined}
      >
        <div className='shrink-0 md:flex md:w-2/5 md:items-center md:justify-center md:overflow-y-auto'>
          <AudioNowPlayingCard
            {...np.card}
            variant={isMobile ? 'row' : 'stack'}
            compact={o.loop.range.phase !== 'off'}
          />
        </div>
        <div className='min-h-0 flex-1 md:overflow-hidden'>
          <AudioSidePanel
            tab={sideTab}
            onTabChange={setSideTab}
            bookmarkCount={o.moment.bookmarks.length}
            queueContent={
              <AudioQueuePanel
                queue={queue}
                currentIndex={currentIndex}
                isMixed={o.isMixed}
                onPlayAt={playAt}
                onRemove={removeAt}
                onReorder={reorder}
                onClear={clearQueue}
                {...np.queueBookmark}
              />
            }
            bookmarkContent={
              <AudioBookmarkListBody
                bookmarks={o.moment.bookmarks}
                annotations={o.ma.annotations}
                files={content.files}
                playingFileIndex={playingOther ? null : o.currentFileIndex}
                currentMs={Math.round(o.c.currentTime * 1000)}
                onPlay={o.jumpToBookmark}
                onEdit={o.moment.openEdit}
                onDelete={o.moment.deleteMoment}
                onAdd={playingOther ? undefined : o.moment.addAt}
                onAddTrack={np.onAddTrack}
                onLoop={o.loop.startFromBookmark}
              />
            }
          />
        </div>
      </div>
      <AudioTransportBar
        c={o.c}
        onPrev={prev}
        onNext={next}
        hasPrev={currentIndex > 0 || o.c.currentTime > 0}
        hasNext={currentIndex >= 0 && currentIndex < queue.length - 1}
        repeatMode={repeatMode}
        onCycleRepeat={cycleRepeatMode}
        fallbackDurationMs={currentItem?.durationMs ?? null}
        trackError={o.trackError}
        // content.bookmarks はこの作品のものしか持たないため、他作品再生中はシークバー上にも
        // 出さない（ヘッダーの「しおりを追加」を隠すのと同じ理由）
        bookmarks={playingOther ? [] : o.moment.bookmarks}
        currentFileIndex={o.currentFileIndex}
        loop={o.loop}
        onSaveBookmark={saveLoopAsBookmark}
        onOpenDetail={o.loopDetail.openDetail}
      />
    </div>
  );
}
