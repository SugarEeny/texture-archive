import { VideoTimeLabel } from './VideoTimeLabel';
import { ViewerFileChip } from '../list/ViewerFileChip';
import { VideoSeekRow } from './VideoSeekRow';
import { VideoBookmarkButton } from './VideoBookmarkButton';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { LoopRange } from '../../../utils/loopRange';

interface Props {
  currentTime: number;
  duration: number;
  bookmarks: ContentDetailBookmark[];
  onSeek: (t: number) => void;
  onCommitSeek: (t: number) => void;
  hasAnnotation: boolean;
  onOpenInfo: () => void;
  fileChip?: { onOpen: () => void };
  /** A-B 区間リピートの状態。未指定（= VideoSeekRow の既定 LOOP_OFF）では従来どおり何も重ねない */
  loopRange?: LoopRange;
}

/** 動画操作バー 上段: 現在位置/長さ・情報ボタン・シークバー（+ A-B オーバーレイ） */
export function VideoControlsTopRow({
  currentTime,
  duration,
  bookmarks,
  onSeek,
  onCommitSeek,
  hasAnnotation,
  onOpenInfo,
  fileChip,
  loopRange
}: Props) {
  return (
    <div className='flex flex-col gap-3'>
      <div className='flex items-center justify-between gap-2'>
        <div className='flex min-w-0 items-center gap-3'>
          <VideoTimeLabel currentTime={currentTime} duration={duration} />
          {fileChip && <ViewerFileChip onClick={fileChip.onOpen} title='ギャラリーを開く' />}
        </div>
        <VideoBookmarkButton hasAnnotation={hasAnnotation} onClick={onOpenInfo} />
      </div>
      <VideoSeekRow
        currentTime={currentTime}
        duration={duration}
        bookmarks={bookmarks}
        onSeek={onSeek}
        onCommitSeek={onCommitSeek}
        loopRange={loopRange}
      />
    </div>
  );
}
