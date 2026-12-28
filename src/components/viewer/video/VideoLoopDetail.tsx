/**
 * 動画ビューアーの区間の詳細調整モーダル。音声側の AudioLoopDetail と同型。
 * 対象は今表示中の動画ファイルと、今選んでいる音声トラック（波形はそのトラックの peaks）。
 * fps が分からないときはコマ対を出さず、端はコマ頭へ吸着せず秒のまま動く。
 */
import { fileDisplayName } from '../../../utils/fileDisplayName';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';
import type { ContentDetail } from '../../../types/ui';
import { LoopDetailModal } from '../loopDetail/LoopDetailModal';
import { LoopFramePair } from '../loopDetail/LoopFramePair';

interface Props {
  open: boolean;
  onClose: () => void;
  content: ContentDetail;
  fileIndex: number;
  /** 今選んでいる音声トラック（0 起点） */
  audioIndex: number;
  /** 動画の長さ（秒） */
  duration: number;
  fps: number | null;
  title: string;
  loop: UseLoopRangeResult;
  /** 継ぎ目の試聴の前に主の再生を止める */
  onBeforeSeamPreview?: () => void;
}

export function VideoLoopDetail({
  open,
  onClose,
  content,
  fileIndex,
  audioIndex,
  duration,
  fps,
  title,
  loop,
  onBeforeSeamPreview
}: Props) {
  const { phase, a, b } = loop.range;
  if (phase !== 'looping' || a == null || b == null || !(duration > 0)) return null;
  const file = content.files[fileIndex];
  return (
    <LoopDetailModal
      open={open}
      onClose={onClose}
      kind='video'
      contentId={content.id}
      fileIndex={fileIndex}
      audioIndex={audioIndex}
      duration={duration}
      fps={fps ?? undefined}
      initial={{ a, b }}
      title={title}
      subtitle={file ? (fileDisplayName(file) ?? undefined) : undefined}
      renderTop={
        fps
          ? ({ draft, nudge }) => (
              <LoopFramePair
                contentId={content.id}
                fileIndex={fileIndex}
                fps={fps}
                version={content.updatedAt}
                draft={draft}
                nudge={nudge}
              />
            )
          : undefined
      }
      onApply={loop.startFromBookmark}
      onBeforeSeamPreview={onBeforeSeamPreview}
    />
  );
}
