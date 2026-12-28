import { useState, useCallback, useEffect } from 'react';
import { ViewerFloatingPanel } from '../ViewerFloatingPanel';
import { VideoControlsTopRow } from './VideoControlsTopRow';
import { VideoControlsBottomRow } from './VideoControlsBottomRow';
import { VideoControlsCompactBar } from './VideoControlsCompactBar';
import { ViewerLoopRow } from '../ViewerLoopRow';
import { FLOATING_DIVIDER } from '../floatingMenuStyles';
import type { AudioMenuProps } from './VideoControlsCluster';
import type { VideoController } from '../../../hooks/viewer/useVideoController';
import type { VideoQuality } from '../../../types/video';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';

interface Props {
  visible: boolean;
  /** スマホ横画面のみ true。VideoViewerBody が単一情報源として算出し渡す。 */
  compact: boolean;
  c: VideoController;
  fps: number | null;
  quality: VideoQuality;
  qualities: VideoQuality[];
  onQuality: (q: VideoQuality) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  showFullscreen?: boolean;
  bookmarks: ContentDetailBookmark[];
  hasAnnotation?: boolean;
  onOpenInfo: () => void;
  fileChip?: { onOpen: () => void };
  showRotate?: boolean;
  rotated?: boolean;
  onToggleRotate?: () => void;
  audio?: AudioMenuProps;
  pip?: { supported: boolean; active: boolean; toggle: () => void };
  /** 幅の広い操作バー（compact でない時）だけ PiP の隣に「バックグラウンド再生」を出す */
  onBackground?: () => void;
  /** A-B 区間リピート（useLoopRange の戻り値そのもの） */
  loop: UseLoopRangeResult;
  /** 渡されたときだけループ行に「しおりとして保存」ボタンを出す（第15段） */
  onSaveBookmark?: () => void;
  /** 渡されたときだけループ行に「詳細調整」ボタンを出す */
  onOpenDetail?: () => void;
}

/**
 * 動画ビューアーの下部フローティング操作バー。スマホ横画面では `VideoControlsCompactBar`
 * （切り出し済み）へ委譲し、ここでは通常レイアウトとの分岐＋スクラブ状態の一元管理だけを持つ。
 */
export function VideoControlsBar({
  visible,
  compact,
  c,
  fps,
  quality,
  qualities,
  onQuality,
  isFullscreen,
  onToggleFullscreen,
  showFullscreen = true,
  bookmarks,
  hasAnnotation = false,
  onOpenInfo,
  fileChip,
  showRotate = false,
  rotated = false,
  onToggleRotate,
  audio,
  pip,
  onBackground,
  loop,
  onSaveBookmark,
  onOpenDetail
}: Props) {
  const [scrub, setScrub] = useState<number | null>(null);
  const displayTime = scrub ?? c.currentTime;
  // 微調整ステッパーの刻み呼び名。orchestrator 側の step（frameStepSeconds(fps)）決定と揃える
  const stepLabel = fps ? '1 コマ' : '0.1 秒';

  const commitSeek = useCallback(
    (t: number) => {
      setScrub(t);
      c.seek(t);
    },
    [c]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- スクラブ表示と currentTime の調停
    if (scrub !== null && Math.abs(c.currentTime - scrub) < 0.6) setScrub(null);
  }, [c.currentTime, scrub]);

  if (compact) {
    return (
      <VideoControlsCompactBar
        visible={visible}
        c={c}
        displayTime={displayTime}
        fps={fps}
        quality={quality}
        qualities={qualities}
        onQuality={onQuality}
        isFullscreen={isFullscreen}
        onToggleFullscreen={onToggleFullscreen}
        showFullscreen={showFullscreen}
        bookmarks={bookmarks}
        hasAnnotation={hasAnnotation}
        onOpenInfo={onOpenInfo}
        fileChip={fileChip}
        showRotate={showRotate}
        rotated={rotated}
        onToggleRotate={onToggleRotate}
        audio={audio}
        pip={pip}
        loop={loop}
        stepLabel={stepLabel}
        onSeek={setScrub}
        onCommitSeek={commitSeek}
        onSaveBookmark={onSaveBookmark}
        onOpenDetail={onOpenDetail}
      />
    );
  }

  return (
    <ViewerFloatingPanel visible={visible}>
      <VideoControlsTopRow
        currentTime={displayTime}
        duration={c.duration}
        bookmarks={bookmarks}
        onSeek={setScrub}
        onCommitSeek={commitSeek}
        hasAnnotation={hasAnnotation}
        onOpenInfo={onOpenInfo}
        fileChip={fileChip}
        loopRange={loop.range}
      />
      <VideoControlsBottomRow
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
        onBackground={onBackground}
        loop={loop}
      />
      {/* looping 中だけ3段目として出す。枠線の要否だけここで分岐する（音声側 AudioTransportBar と同型） */}
      {loop.range.phase === 'looping' && (
        <div className={`border-t ${FLOATING_DIVIDER} pt-3`}>
          <ViewerLoopRow
            range={loop.range}
            onNudge={loop.nudge}
            onSaveBookmark={onSaveBookmark}
            onOpenDetail={onOpenDetail}
            onClear={loop.clear}
            stepLabel={stepLabel}
            tone='floating'
          />
        </div>
      )}
    </ViewerFloatingPanel>
  );
}
