import { Pause, Play, Square } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';
import { useOverlayLayersPlaying } from './useOverlayLayersPlaying';
import { overlayHover } from './overlaySurface';
import type { OverlaySurface } from './overlaySurface';
import { useOverlayActions, useOverlayState } from '../../contexts/OverlayPlaybackContext';

interface Props {
  surface?: OverlaySurface;
  /** ボタンの寸法クラス（既定 size-8。詰めた並びでは size-7） */
  size?: string;
}

/**
 * 重ねた層の一括操作（全体を一時停止 ⇄ 全体を再開 / すべて停止）。アイコンだけのボタン。
 * 対象は重ねた層だけ（メインは含めない）。
 */
export function OverlayBulkActions({ surface = 'popover', size = 'size-8' }: Props) {
  const { layers } = useOverlayState();
  const { getLayerElementRef, clearAll } = useOverlayActions();
  const playing = useOverlayLayersPlaying();

  const toggleAll = () => {
    for (const l of layers) {
      const el = getLayerElementRef(l.id).current;
      if (!el) continue;
      if (playing) el.pause();
      else void el.play();
    }
  };

  const toggleLabel = playing ? '全体を一時停止' : '全体を再開';
  const cls = cn(size, overlayHover(surface));
  return (
    <div className='flex items-center gap-1'>
      <Button
        variant='ghost'
        size='icon'
        className={cls}
        aria-label={toggleLabel}
        title={toggleLabel}
        onClick={toggleAll}
      >
        {playing ? <Pause className='size-4' /> : <Play className='size-4' />}
      </Button>
      <Button
        variant='ghost'
        size='icon'
        className={cls}
        aria-label='すべて停止'
        title='すべて停止'
        onClick={clearAll}
      >
        <Square className='size-4' fill='currentColor' />
      </Button>
    </div>
  );
}
