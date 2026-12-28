/** 音声ビューアーの区間の詳細調整モーダル。対象は URL の作品ではなく今鳴っている項目 */
import { audioTrackTitle } from '../../../utils/audioTrackLabel';
import type { AudioQueueItem } from '../../../utils/audioQueue';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';
import { LoopDetailModal } from '../loopDetail/LoopDetailModal';

interface Props {
  open: boolean;
  onClose: () => void;
  currentItem: AudioQueueItem | null;
  /** 再生中の要素の長さ（秒） */
  duration: number;
  loop: UseLoopRangeResult;
  /** 継ぎ目の試聴の前に主の再生を止める */
  onBeforeSeamPreview?: () => void;
}

export function AudioLoopDetail({
  open,
  onClose,
  currentItem,
  duration,
  loop,
  onBeforeSeamPreview
}: Props) {
  const { phase, a, b } = loop.range;
  // 区間が確定していない・長さが分からない間は開けない（ループ行のボタン自体が出ていない）
  if (!currentItem || phase !== 'looping' || a == null || b == null || !(duration > 0)) return null;
  return (
    <LoopDetailModal
      open={open}
      onClose={onClose}
      kind='audio'
      contentId={currentItem.contentId}
      fileIndex={currentItem.fileIndex}
      duration={duration}
      initial={{ a, b }}
      title={currentItem.contentTitle}
      subtitle={audioTrackTitle(currentItem)}
      onApply={loop.startFromBookmark}
      onBeforeSeamPreview={onBeforeSeamPreview}
    />
  );
}
