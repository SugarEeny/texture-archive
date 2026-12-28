import { Volume2, VolumeX } from 'lucide-react';
import { Button } from '../../ui/button';
import { timeToFrame } from '../../../utils/videoFrame';
import { FLOATING_ICON, FLOATING_TEXT_MUTED } from '../floatingMenuStyles';
import type { VideoController } from '../../../hooks/viewer/useVideoController';

interface Props {
  c: VideoController;
  /** fps（null なら不明＝フレーム番号は非表示） */
  fps: number | null;
  /** SP（タッチ端末・幅<1024）のとき true — 音量スライダーを非表示にする */
  sp?: boolean;
}

const ICON = `${FLOATING_ICON} shrink-0`;

/** 操作バー右側: フレーム番号・ミュート・音量。再生/スキップ/コマ送りはキーボード/ジェスチャー側に集約。 */
export function VideoTransport({ c, fps, sp = false }: Props) {
  return (
    <>
      {/* 時刻は上段に移動したためフレーム番号のみ残す */}
      {fps != null && (
        <span className={`text-xs tabular-nums ${FLOATING_TEXT_MUTED}`}>
          #{timeToFrame(c.currentTime, fps)}
        </span>
      )}
      <Button variant='ghost' size='icon' className={ICON} title='ミュート' onClick={c.toggleMute}>
        {c.muted ? <VolumeX className='size-5' /> : <Volume2 className='size-5' />}
      </Button>
      {!sp && (
        <input
          type='range'
          min={0}
          max={1}
          step={0.05}
          value={c.muted ? 0 : c.volume}
          onChange={(e) => c.setVolume(Number(e.target.value))}
          aria-label='音量'
          className='h-1 w-16 cursor-pointer accent-primary'
        />
      )}
    </>
  );
}
