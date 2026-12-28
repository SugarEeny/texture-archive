import { MarqueeText } from '../common/MarqueeText';
import { memo } from 'react';
import { Tv } from 'lucide-react';
import { Button } from '../ui/button';
import { RotationAwareSlider as Slider } from '../common/RotationAwareSlider';
import { SquareThumb } from '../common/SquareThumb';
import { canSetMediaVolume } from '../../utils/mediaVolumeSupport';
import { cn } from '../../lib/utils';
import {
  LayerLoopButton,
  LayerMuteButton,
  LayerPlayButton,
  LayerRemoveButton,
  LayerSeek
} from './OverlayLayerControls';
import { OverlayLayerSubline } from './OverlayLayerSubline';
import { useOverlayLayerView } from './useOverlayLayerView';
import { overlayHover } from './overlaySurface';
import type { OverlaySurface } from './overlaySurface';
import type { OverlayLayer } from '../../utils/overlayLayers';

interface Props {
  layer: OverlayLayer;
  surface?: OverlaySurface;
}

const SIZE = 'size-8';

/**
 * 重ねて再生の 1 層の行（ポップオーバー / SP 下シート共通）。
 * 再生位置は行の中で層の要素から購読する（Context には載せない）。
 * 1 段目 = サムネ・題名・種別と経過・再生・外す / 2 段目 = シーク・ミュート・音量・ループ。
 */
export const OverlayLayerRow = memo(function OverlayLayerRow({
  layer,
  surface = 'popover'
}: Props) {
  const view = useOverlayLayerView(layer);
  const { c, KindIcon, canStage, onStage } = view;
  const btn = { view, size: SIZE, surface };

  return (
    <div data-testid='overlay-layer-row' className='flex flex-col gap-1.5 rounded-xl px-3 py-2'>
      <div className='flex items-center gap-3'>
        <div className='w-10 shrink-0'>
          <SquareThumb
            src={layer.thumbnailUrl}
            alt=''
            fallback={<KindIcon className='size-4' />}
            className='rounded-lg'
          />
        </div>
        <div className='min-w-0 flex-1'>
          <MarqueeText as='div' text={layer.title} className='text-sm font-semibold' />
          <OverlayLayerSubline view={view} surface={surface} />
        </div>
        <LayerPlayButton {...btn} />
        <LayerRemoveButton {...btn} />
      </div>
      <div className='flex items-center gap-2 pl-13'>
        <LayerSeek view={view} />
        <LayerMuteButton {...btn} />
        {canSetMediaVolume() && (
          <Slider
            aria-label='音量'
            className='w-14 shrink-0 cursor-pointer'
            value={[c.muted ? 0 : c.volume]}
            max={1}
            step={0.01}
            onValueChange={([v]) => c.setVolume(v)}
          />
        )}
        <LayerLoopButton {...btn} />
      </div>
      {canStage && (
        <div className='pl-13'>
          <Button
            variant='ghost'
            size='sm'
            className={cn(
              'h-7 gap-1.5 px-2 text-xs',
              overlayHover(surface),
              onStage && 'text-primary'
            )}
            aria-pressed={onStage}
            disabled={onStage}
            onClick={view.setStage}
          >
            <Tv className='size-3.5' />
            {onStage ? '映像を表示中' : '映像を出す'}
          </Button>
        </div>
      )}
    </div>
  );
});
