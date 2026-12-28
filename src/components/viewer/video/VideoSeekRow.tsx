import { cn } from '@/lib/utils';
import { ViewerSeekBar } from '../ViewerSeekBar';
import { BookmarkSeekMarkers } from '../BookmarkSeekMarkers';
import { ViewerLoopSeekOverlay } from '../ViewerLoopSeekOverlay';
import { LOOP_OFF, type LoopRange } from '../../../utils/loopRange';
import type { ContentDetailBookmark } from '../../../types/ui';

interface Props {
  currentTime: number;
  duration: number;
  bookmarks: ContentDetailBookmark[];
  onSeek: (t: number) => void;
  onCommitSeek: (t: number) => void;
  /** A-B 区間リピートの状態。未指定（= LOOP_OFF）では従来どおり何も重ねない */
  loopRange?: LoopRange;
}

/** シークバー + ブックマークマーカー + A-B オーバーレイ。VideoControlsTopRow / compact 両方で使う。 */
export function VideoSeekRow({
  currentTime,
  duration,
  bookmarks,
  onSeek,
  onCommitSeek,
  loopRange = LOOP_OFF
}: Props) {
  return (
    // A 待ち（armed）ラベルぶんの上余白。off では普段どおり詰める（音声側 AudioSeekRow と同じ流儀）
    <div className={cn(loopRange.phase !== 'off' && 'pt-6')}>
      <ViewerSeekBar
        min={0}
        max={duration || 1}
        step={0.1}
        value={currentTime}
        onValueChange={onSeek}
        onValueCommit={onCommitSeek}
      >
        <BookmarkSeekMarkers bookmarks={bookmarks} duration={duration} />
        <ViewerLoopSeekOverlay range={loopRange} duration={duration} tone='floating' />
      </ViewerSeekBar>
    </div>
  );
}
