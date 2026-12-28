import { ViewerFloatingPanel } from '../ViewerFloatingPanel';
import { VideoControlsCluster, type AudioMenuProps } from './VideoControlsCluster';
import { VideoSeekRow } from './VideoSeekRow';
import { VideoTimeLabel } from './VideoTimeLabel';
import { ViewerFileChip } from '../list/ViewerFileChip';
import { VideoBookmarkButton } from './VideoBookmarkButton';
import { ViewerLoopRow } from '../ViewerLoopRow';
import { ViewerLoopToggleButton } from '../ViewerLoopToggleButton';
import type { VideoController } from '../../../hooks/viewer/useVideoController';
import type { VideoQuality } from '../../../types/video';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';

interface Props {
  visible: boolean;
  c: VideoController;
  /** スクラブ中は指の位置、それ以外は c.currentTime（VideoControlsBar が単一情報源として算出） */
  displayTime: number;
  fps: number | null;
  quality: VideoQuality;
  qualities: VideoQuality[];
  onQuality: (q: VideoQuality) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  showFullscreen: boolean;
  bookmarks: ContentDetailBookmark[];
  hasAnnotation: boolean;
  onOpenInfo: () => void;
  fileChip?: { onOpen: () => void };
  showRotate: boolean;
  rotated: boolean;
  onToggleRotate?: () => void;
  audio?: AudioMenuProps;
  pip?: { supported: boolean; active: boolean; toggle: () => void };
  /** A-B 区間リピート（useLoopRange の戻り値そのもの） */
  loop: UseLoopRangeResult;
  /** 微調整ステッパーの刻み呼び名。VideoControlsBar 側で fps から算出したものをそのまま使う */
  stepLabel: string;
  onSeek: (t: number) => void;
  onCommitSeek: (t: number) => void;
  /** 渡されたときだけループ行に「しおりとして保存」ボタンを出す（第15段） */
  onSaveBookmark?: () => void;
  /** 渡されたときだけループ行に「詳細調整」ボタンを出す */
  onOpenDetail?: () => void;
}

/**
 * 動画操作バー（スマホ横画面 = compact 用）。`VideoControlsBar` から切り出し
 * （行数規約の目安超過対策。通常レイアウトとの分岐だけを親に残す）。
 */
export function VideoControlsCompactBar({
  visible,
  c,
  displayTime,
  fps,
  quality,
  qualities,
  onQuality,
  isFullscreen,
  onToggleFullscreen,
  showFullscreen,
  bookmarks,
  hasAnnotation,
  onOpenInfo,
  fileChip,
  showRotate,
  rotated,
  onToggleRotate,
  audio,
  pip,
  loop,
  stepLabel,
  onSeek,
  onCommitSeek,
  onSaveBookmark,
  onOpenDetail
}: Props) {
  return (
    <ViewerFloatingPanel visible={visible} compact>
      <div className='flex items-center justify-between gap-2'>
        <div className='flex min-w-0 items-center gap-3'>
          <VideoTimeLabel currentTime={displayTime} duration={c.duration} />
          {fileChip && <ViewerFileChip onClick={fileChip.onOpen} title='ギャラリーを開く' />}
        </div>
        <div className='flex items-center gap-1'>
          {/* しおりボタンの左に置く（音声側もキューリピートの隣＝左寄りに置いた系統に揃える） */}
          <ViewerLoopToggleButton
            phase={loop.range.phase}
            onClick={loop.toggle}
            tone='floating'
            compact
          />
          <VideoBookmarkButton hasAnnotation={hasAnnotation} onClick={onOpenInfo} />
          <VideoControlsCluster
            c={c}
            fps={fps}
            quality={quality}
            qualities={qualities}
            onQuality={onQuality}
            isFullscreen={isFullscreen}
            onToggleFullscreen={onToggleFullscreen}
            showFullscreen={showFullscreen}
            showRotate={showRotate}
            rotated={rotated}
            onToggleRotate={onToggleRotate}
            audio={audio}
            pip={pip}
          />
        </div>
      </div>
      <VideoSeekRow
        currentTime={displayTime}
        duration={c.duration}
        bookmarks={bookmarks}
        onSeek={onSeek}
        onCommitSeek={onCommitSeek}
        loopRange={loop.range}
      />
      {/* looping 以外は ViewerLoopRow 自身が null を返すため、ここでの分岐は不要 */}
      <ViewerLoopRow
        range={loop.range}
        onNudge={loop.nudge}
        onSaveBookmark={onSaveBookmark}
        onOpenDetail={onOpenDetail}
        onClear={loop.clear}
        stepLabel={stepLabel}
        compact
        tone='floating'
      />
    </ViewerFloatingPanel>
  );
}
