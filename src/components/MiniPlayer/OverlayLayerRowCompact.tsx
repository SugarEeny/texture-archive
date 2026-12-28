import { MarqueeText } from '../common/MarqueeText';
import { memo } from 'react';
import { SquareThumb } from '../common/SquareThumb';
import {
  LayerLoopButton,
  LayerMuteButton,
  LayerPlayButton,
  LayerRemoveButton,
  LayerSeek
} from './OverlayLayerControls';
import { OverlayLayerSubline } from './OverlayLayerSubline';
import { useOverlayLayerView } from './useOverlayLayerView';
import type { OverlaySurface } from './overlaySurface';
import type { OverlayLayer } from '../../utils/overlayLayers';

interface Props {
  layer: OverlayLayer;
  surface?: OverlaySurface;
}

const SIZE = 'size-7';

/**
 * 重ねて再生の 1 層の詰めた行（スマホ横画面の浮遊パネル用。高さ 44px）。
 * 32px サムネ・題名 + 種別 / 経過・シーク・ミュート・ループ・再生・外す。ステージも音量スライダーも出さない
 * （動画の層は音だけ鳴る扱いで、種別表示は通常の行と同じ）。
 */
export const OverlayLayerRowCompact = memo(function OverlayLayerRowCompact({
  layer,
  surface = 'popover'
}: Props) {
  const view = useOverlayLayerView(layer);
  const btn = { view, size: SIZE, surface };

  return (
    <div data-testid='overlay-layer-row' className='flex h-11 items-center gap-2 rounded-xl px-2'>
      <div className='w-8 shrink-0'>
        <SquareThumb
          src={layer.thumbnailUrl}
          alt=''
          fallback={<view.KindIcon className='size-3.5' />}
          iconSize={14}
          className='rounded-lg'
        />
      </div>
      <div className='w-48 shrink-0'>
        <MarqueeText
          as='div'
          text={layer.title}
          className='text-[13px] leading-[18px] font-semibold'
        />
        <OverlayLayerSubline view={view} surface={surface} compact />
      </div>
      <LayerSeek view={view} className='min-w-12' />
      <LayerMuteButton {...btn} />
      <LayerLoopButton {...btn} />
      <LayerPlayButton {...btn} />
      <LayerRemoveButton {...btn} />
    </div>
  );
});
