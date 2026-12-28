import { useContext } from 'react';
import type { RefObject } from 'react';
import { VideoMomentInfoModal } from './VideoMomentInfoModal';
import { VideoSettingsDialog } from './VideoSettingsDialog';
import { ViewerVariantModal } from '../ViewerVariantModal';
import { ViewerListModal } from '../list/ViewerListModal';
import { VideoFileListBody } from '../list/VideoFileListBody';
import { VideoBookmarkListBody } from '../list/VideoBookmarkListBody';
import { VideoQueueListBody } from '../list/VideoQueueListBody';
import type { useVideoBookmarkModals } from '../../../hooks/viewer/useVideoBookmarkModals';
import type { useVideoMomentAnnotations } from '../../../hooks/viewer/useVideoMomentAnnotations';
import type { ContentDetailFile } from '../../../types/ui';
import type { ResolvedVariantMember } from '../../../utils/variantDisplay';
import type { VideoListTab } from '../../../utils/videoListPanelStore';
import { AudioQueueContext } from '../../../contexts/PersistentAudioContext';

interface Props {
  bm: ReturnType<typeof useVideoBookmarkModals>;
  ma: ReturnType<typeof useVideoMomentAnnotations>;
  videoRef: RefObject<HTMLVideoElement | null>;
  contentId: number;
  fileIndex: number;
  /** 今の再生位置（ms）。ブックマーク一覧の「表示中」と空状態の追加位置に使う */
  currentMs: number;
  onGoto: (ms: number) => void;
  /** 渡されたときだけ、範囲ブックマークの行にループボタンを出す（第14段） */
  onLoop?: (positionStart: number, positionEnd: number) => void;
  files: ContentDetailFile[];
  onSelectFile: (index: number) => void;
  variantOpen: boolean;
  setVariantOpen: (open: boolean) => void;
  variantMembers: ResolvedVariantMember[];
  onSelectVariant: (id: number) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
}

/** 動画ビューアーのモーダル群（モーメント情報・ギャラリー・設定・バリアント）。 */
export function VideoViewerModals({
  bm,
  ma,
  videoRef,
  contentId,
  fileIndex,
  currentMs,
  onGoto,
  onLoop,
  files,
  onSelectFile,
  variantOpen,
  setVariantOpen,
  variantMembers,
  onSelectVariant,
  settingsOpen,
  setSettingsOpen
}: Props) {
  // Provider 外でも throw しない（ビューアーの部品は Provider 無しのテストでも描画される）
  const queueLength = useContext(AudioQueueContext)?.queue.length ?? 0;
  const annotation = bm.editingBookmark
    ? ma.annotations.get(`${bm.editingBookmark.fileIndex}:${bm.editingBookmark.positionStart}`)
    : null;

  const galleryTabs = [
    {
      key: 'files',
      label: 'ファイル',
      count: files.length,
      content: (
        <VideoFileListBody
          contentId={contentId}
          files={files}
          currentFileIndex={fileIndex}
          onSelect={onSelectFile}
          onClose={() => bm.setListOpen(false)}
        />
      )
    },
    {
      key: 'bookmarks',
      label: 'ブックマーク',
      count: bm.bookmarks.length,
      content: (
        <VideoBookmarkListBody
          contentId={contentId}
          bookmarks={bm.bookmarks}
          annotations={ma.annotations}
          currentMs={currentMs}
          onGoto={onGoto}
          onEdit={bm.openEdit}
          onDelete={(id) => bm.deleteMoment(bm.bookmarks.find((b) => b.id === id)!)}
          onAdd={bm.addAt}
          onClose={() => bm.setListOpen(false)}
          onLoop={onLoop}
        />
      )
    },
    {
      key: 'queue',
      label: 'キュー',
      count: queueLength,
      // 件数はキューが持つ（作品ごとの一覧と違い、ここだけ作品を跨ぐ）
      content: <VideoQueueListBody />
    }
  ];

  return (
    <>
      <VideoMomentInfoModal
        open={bm.infoOpen}
        onOpenChange={bm.setInfoOpen}
        videoRef={videoRef}
        startMs={bm.startMs}
        initialEndMs={bm.initialEndMs}
        bookmark={bm.editingBookmark}
        annotation={annotation}
        onSaveMoment={bm.saveMoment}
        onDeleteMoment={bm.deleteMoment}
      />
      <ViewerListModal
        open={bm.listOpen}
        onOpenChange={bm.setListOpen}
        tabs={galleryTabs}
        activeTab={bm.listTab}
        onTabChange={(key) => bm.setListTab(key as VideoListTab)}
      />
      <ViewerVariantModal
        open={variantOpen}
        onOpenChange={setVariantOpen}
        members={variantMembers}
        onSelect={onSelectVariant}
      />
      <VideoSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}
