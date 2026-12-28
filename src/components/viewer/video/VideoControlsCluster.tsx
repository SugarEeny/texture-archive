import {
  Headphones,
  Maximize,
  Minimize,
  RotateCw,
  RotateCcw,
  PictureInPicture
} from 'lucide-react';
import { Button } from '../../ui/button';
import { VideoTransport } from './VideoTransport';
import { VideoQualityMenu } from './VideoQualityMenu';
import { VideoAudioTrackMenu } from './VideoAudioTrackMenu';
import { VideoSpeedMenu } from './VideoSpeedMenu';
import { FLOATING_ICON } from '../floatingMenuStyles';
import { useTouchSurface } from '../../../hooks/useTouchSurface';
import type { VideoController } from '../../../hooks/viewer/useVideoController';
import type { VideoQuality, VideoAudioTrack } from '../../../types/video';

interface PipButtonProps {
  supported: boolean;
  active: boolean;
  toggle: () => void;
}

/** 音声トラック選択メニューへ渡す props（VideoControlsBottomRow / VideoControlsBar と共有） */
export interface AudioMenuProps {
  tracks: VideoAudioTrack[];
  current: number | null;
  onChange: (index: number) => void;
}

interface Props {
  c: VideoController;
  fps: number | null;
  quality: VideoQuality;
  qualities: VideoQuality[];
  onQuality: (q: VideoQuality) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  /** 全画面ボタンを表示するか（iOS など Fullscreen API 非対応環境では false） */
  showFullscreen?: boolean;
  showRotate?: boolean;
  rotated?: boolean;
  onToggleRotate?: () => void;
  /** 未指定 or tracks が 2 件未満では音声トラックボタンを表示しない */
  audio?: AudioMenuProps;
  /** 未指定 or supported=false では PiP ボタンを表示しない */
  pip?: PipButtonProps;
  /** 渡すと PiP の隣に「バックグラウンド再生（音声のみ）」を出す（幅の広い画面だけ） */
  onBackground?: () => void;
  className?: string;
}

const ICON = `${FLOATING_ICON} shrink-0`;

/** 動画操作クラスタ（音量・音声・速度・画質・回転・全画面・PiP）。VideoControlsBottomRow / compact 両方で使う。 */
export function VideoControlsCluster({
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
  className = ''
}: Props) {
  const sp = useTouchSurface();
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <VideoTransport c={c} fps={fps} sp={sp} />
      {audio && (
        <VideoAudioTrackMenu
          tracks={audio.tracks}
          current={audio.current}
          onChange={audio.onChange}
          sp={sp}
        />
      )}
      <VideoSpeedMenu rate={c.rate} onChange={c.setRate} sp={sp} />
      <VideoQualityMenu quality={quality} qualities={qualities} onChange={onQuality} sp={sp} />
      {showRotate && (
        <Button
          variant='ghost'
          size='icon'
          className={ICON}
          title={rotated ? '縦画面に戻す' : '横回転表示'}
          onClick={onToggleRotate}
        >
          {rotated ? <RotateCcw className='size-5' /> : <RotateCw className='size-5' />}
        </Button>
      )}
      {pip?.supported && (
        <Button
          variant='ghost'
          size='icon'
          className={ICON}
          title='ピクチャーインピクチャー'
          onClick={pip.toggle}
        >
          <PictureInPicture className='size-5' />
        </Button>
      )}
      {onBackground && (
        <Button
          variant='ghost'
          size='icon'
          className={`${ICON} max-md:hidden`}
          title='バックグラウンド再生（音声のみ）'
          onClick={onBackground}
        >
          <Headphones className='size-5' />
        </Button>
      )}
      {showFullscreen && (
        <Button
          variant='ghost'
          size='icon'
          className={ICON}
          title='全画面'
          onClick={onToggleFullscreen}
        >
          {isFullscreen ? <Minimize className='size-5' /> : <Maximize className='size-5' />}
        </Button>
      )}
    </div>
  );
}
