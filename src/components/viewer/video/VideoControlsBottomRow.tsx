import { VideoControlsCluster, type AudioMenuProps } from './VideoControlsCluster';
import { ViewerLoopToggleButton } from '../ViewerLoopToggleButton';
import { FLOATING_TEXT_STRONG, FLOATING_DIVIDER } from '../floatingMenuStyles';
import type { VideoController } from '../../../hooks/viewer/useVideoController';
import type { VideoQuality } from '../../../types/video';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';

interface Props {
  c: VideoController;
  fps: number | null;
  quality: VideoQuality;
  qualities: VideoQuality[];
  onQuality: (q: VideoQuality) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  showFullscreen?: boolean;
  showRotate?: boolean;
  rotated?: boolean;
  onToggleRotate?: () => void;
  audio?: AudioMenuProps;
  pip?: { supported: boolean; active: boolean; toggle: () => void };
  /** 渡すと PiP の隣に「バックグラウンド再生」を出す（VideoControlsCluster 参照） */
  onBackground?: () => void;
  /** A-B 区間リピート（useLoopRange の戻り値そのもの） */
  loop: UseLoopRangeResult;
}

/** 動画操作バー 下段: A-Bボタン（左）・フレーム数・音量・速度・画質・回転・PiP・全画面（右）。 */
export function VideoControlsBottomRow({
  c,
  fps,
  quality,
  qualities,
  onQuality,
  isFullscreen,
  onToggleFullscreen,
  showFullscreen = true,
  showRotate = false,
  rotated = false,
  onToggleRotate,
  audio,
  pip,
  onBackground,
  loop
}: Props) {
  return (
    <div
      className={`flex items-center gap-1 ${FLOATING_TEXT_STRONG} border-t ${FLOATING_DIVIDER} pt-3`}
    >
      <ViewerLoopToggleButton phase={loop.range.phase} onClick={loop.toggle} tone='floating' />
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
        onBackground={onBackground}
        className='ml-auto'
      />
    </div>
  );
}
