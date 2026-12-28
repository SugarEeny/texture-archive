/**
 * 責務: 重ねて再生の行（通常 / 詰めた行）が共有する操作部品。見た目の寸法は呼び出し側が size で決める。
 * 利用元: OverlayLayerRow / OverlayLayerRowCompact
 */
import { Pause, Play, Repeat, Volume2, VolumeX, X } from 'lucide-react';
import { Button } from '../ui/button';
import { RotationAwareSlider as Slider } from '../common/RotationAwareSlider';
import { SEEKBAR_HIT_AREA } from '../common/seekBarStyles';
import { cn } from '../../lib/utils';
import { overlayHover, overlayMutedText } from './overlaySurface';
import type { OverlaySurface } from './overlaySurface';
import type { OverlayLayerView } from './useOverlayLayerView';

interface Props {
  view: OverlayLayerView;
  /** ボタンの寸法クラス（例 size-8） */
  size: string;
  surface: OverlaySurface;
}

export function LayerPlayButton({ view: { c, disabled }, size, surface }: Props) {
  const label = c.playing ? '一時停止' : '再生';
  return (
    <Button
      variant='ghost'
      size='icon'
      className={cn(size, 'shrink-0', overlayHover(surface))}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={c.togglePlay}
    >
      {c.playing ? <Pause className='size-4' /> : <Play className='size-4 translate-x-px' />}
    </Button>
  );
}

export function LayerRemoveButton({ view, size, surface }: Props) {
  return (
    <Button
      variant='ghost'
      size='icon'
      className={cn(size, 'shrink-0', overlayHover(surface), overlayMutedText(surface))}
      aria-label='重ねを外す'
      title='重ねを外す'
      onClick={view.remove}
    >
      <X className='size-4' />
    </Button>
  );
}

export function LayerMuteButton({ view: { c }, size, surface }: Props) {
  const label = c.muted ? 'ミュート解除' : 'ミュート';
  return (
    <Button
      variant='ghost'
      size='icon'
      className={cn(size, 'shrink-0', overlayHover(surface))}
      aria-label={label}
      title={label}
      onClick={c.toggleMute}
    >
      {c.muted ? <VolumeX className='size-4' /> : <Volume2 className='size-4' />}
    </Button>
  );
}

export function LayerLoopButton({ view, size, surface }: Props) {
  const on = view.layer.loop;
  return (
    <Button
      variant='ghost'
      size='icon'
      className={cn(size, 'shrink-0', overlayHover(surface), on && 'bg-primary-soft text-primary')}
      aria-label='ループ'
      aria-pressed={on}
      title='ループ'
      onClick={view.toggleLoop}
    >
      <Repeat className='size-4' />
    </Button>
  );
}

export function LayerSeek({
  view: { scrub, position, total, disabled },
  className
}: {
  view: OverlayLayerView;
  className?: string;
}) {
  return (
    <Slider
      aria-label='シーク'
      className={cn('min-w-0 flex-1 cursor-pointer', SEEKBAR_HIT_AREA, className)}
      value={[Math.min(position, Math.max(total, 1))]}
      max={Math.max(total, 1)}
      step={1}
      disabled={disabled}
      onPointerDown={scrub.onPointerDown}
      onPointerUp={scrub.onPointerUp}
      onValueChange={scrub.onValueChange}
      onValueCommit={scrub.onValueCommit}
    />
  );
}
